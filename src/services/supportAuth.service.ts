import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import type { SupportPresenceStatus } from "@prisma/client";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { AppError } from "../middleware/errorHandler.js";
import {
  resolveStaffEffectivePermissions,
  type AuthenticatedSupportStaffContext,
} from "../middleware/supportAuthMiddleware.js";
import { isValidUuid } from "../middleware/vendorAdminMiddleware.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { logAction } from "./audit.service.js";
import { sendSupportMfaOtpEmail } from "./email.service.js";
import { seedSupportDefaults } from "./supportSeed.service.js";

const OTP_REGEX = /^\d{6}$/;

const generateNumericOtp = (): string =>
  crypto.randomInt(100000, 1000000).toString();

const signSupportSessionToken = (staff: {
  id: string;
  email: string;
  staffCode: string;
}): string => {
  const options: SignOptions = {
    expiresIn: env.jwtExpiresIn as SignOptions["expiresIn"],
  };
  return jwt.sign(
    {
      id: staff.id,
      role: "support_staff",
      email: staff.email,
      staffCode: staff.staffCode,
    },
    env.jwtSecret,
    options
  );
};

const signMfaChallengeToken = (staff: {
  id: string;
  email: string;
}): string =>
  jwt.sign(
    {
      id: staff.id,
      role: "support_staff",
      email: staff.email,
      purpose: "support_mfa_challenge",
    },
    env.jwtSecret,
    { expiresIn: `${env.otpExpiresMinutes}m` }
  );

export const loginSupportStaff = async ({
  email,
  password,
  ipAddress = null,
}: {
  email?: unknown;
  password?: unknown;
  ipAddress?: string | null;
}) => {
  await seedSupportDefaults();

  const normalizedEmail =
    typeof email === "string" ? email.trim().toLowerCase() : "";
  const rawPassword = typeof password === "string" ? password : "";

  if (!normalizedEmail || !rawPassword) {
    throw new AppError("Email and password are required.", 400);
  }

  const staffRow = await prisma.supportStaff.findUnique({
    where: { email: normalizedEmail },
    include: {
      department: { select: { id: true, code: true, name: true } },
      role: { select: { id: true, code: true, name: true } },
    },
  });

  if (!staffRow) {
    throw new AppError("Invalid support credentials.", 401);
  }

  const passwordMatches = await bcrypt.compare(rawPassword, staffRow.passwordHash);
  if (!passwordMatches) {
    throw new AppError("Invalid support credentials.", 401);
  }

  if (!staffRow.isActive || staffRow.status !== "ACTIVE") {
    throw new AppError(
      staffRow.status === "SUSPENDED"
        ? "Your support account has been suspended by SuperAdmin."
        : "Your support account is inactive.",
      403
    );
  }

  const settings = await prisma.supportSettings.findUnique({
    where: { id: "default" },
    select: { requireMfaForStaff: true },
  });

  const requireMfa = Boolean(staffRow.mfaEnabled || settings?.requireMfaForStaff);
  if (requireMfa) {
    const otp = generateNumericOtp();
    const otpHash = await bcrypt.hash(otp, 10);
    const expiresAt = new Date(Date.now() + env.otpExpiresMinutes * 60 * 1000);

    await prisma.supportStaff.update({
      where: { id: staffRow.id },
      data: {
        otpCodeHash: otpHash,
        otpExpiresAt: expiresAt,
        otpAttempts: 0,
        otpLastSentAt: new Date(),
      },
    });

    await sendSupportMfaOtpEmail({
      toEmail: staffRow.email,
      staffName: staffRow.name,
      otp,
      expiresInMinutes: env.otpExpiresMinutes,
    });

    const challengeToken = signMfaChallengeToken({
      id: staffRow.id,
      email: staffRow.email,
    });

    return {
      requiresOtp: true,
      challengeToken,
      email: staffRow.email,
      expiresInMinutes: env.otpExpiresMinutes,
    };
  }

  const { staff, permissionsList } = await resolveStaffEffectivePermissions(
    staffRow.id
  );
  const token = signSupportSessionToken({
    id: staff.id,
    email: staff.email,
    staffCode: staff.staffCode,
  });

  await prisma.supportStaff.update({
    where: { id: staffRow.id },
    data: {
      lastLoginAt: new Date(),
      lastActiveAt: new Date(),
      availabilityStatus: "ONLINE",
    },
  });

  await logAction({
    actor: staff.id,
    actorRole: "staff",
    action: "SUPPORT_STAFF_LOGIN",
    targetType: "SupportStaff",
    targetId: staff.id,
    metadata: { email: staff.email, staffCode: staff.staffCode },
    ipAddress,
  });

  emitRealtimeEvent({
    event: "support_presence:updated",
    payload: { staffId: staff.id, availabilityStatus: "ONLINE" },
    includeSupportStaff: true,
  });

  return {
    requiresOtp: false,
    token,
    staff: {
      id: staffRow.id,
      staffCode: staffRow.staffCode,
      name: staffRow.name,
      email: staffRow.email,
      department: staffRow.department,
      role: staffRow.role,
      assignedCategories: staff.assignedCategories,
      status: staffRow.status,
      availabilityStatus: "ONLINE" as SupportPresenceStatus,
      mfaEnabled: staffRow.mfaEnabled,
      lastLoginAt: new Date().toISOString(),
    },
    permissions: permissionsList,
  };
};

export const verifySupportMfaOtp = async ({
  challengeToken,
  otp,
  ipAddress = null,
}: {
  challengeToken?: unknown;
  otp?: unknown;
  ipAddress?: string | null;
}) => {
  const tokenStr =
    typeof challengeToken === "string" ? challengeToken.trim() : "";
  const otpStr = typeof otp === "string" ? otp.trim() : "";

  if (!tokenStr || !OTP_REGEX.test(otpStr)) {
    throw new AppError("Valid challenge token and 6-digit OTP code required.", 400);
  }

  let decoded: { id?: string; purpose?: string };
  try {
    decoded = jwt.verify(tokenStr, env.jwtSecret) as typeof decoded;
  } catch {
    throw new AppError("MFA challenge expired. Please sign in again.", 401);
  }

  if (
    decoded.purpose !== "support_mfa_challenge" ||
    !decoded.id ||
    !isValidUuid(decoded.id)
  ) {
    throw new AppError("Invalid MFA challenge token.", 401);
  }

  const staffRow = await prisma.supportStaff.findUnique({
    where: { id: decoded.id },
    include: {
      department: { select: { id: true, code: true, name: true } },
      role: { select: { id: true, code: true, name: true } },
    },
  });

  if (!staffRow || !staffRow.isActive || staffRow.status !== "ACTIVE") {
    throw new AppError("Support staff account is inactive or suspended.", 403);
  }

  if (!staffRow.otpCodeHash || !staffRow.otpExpiresAt) {
    throw new AppError("No pending OTP challenge. Please sign in again.", 400);
  }

  if (staffRow.otpExpiresAt.getTime() < Date.now()) {
    throw new AppError("OTP has expired. Please sign in again.", 401);
  }

  if (staffRow.otpAttempts >= env.otpMaxAttempts) {
    throw new AppError("Too many incorrect OTP attempts. Sign in again.", 429);
  }

  const valid = await bcrypt.compare(otpStr, staffRow.otpCodeHash);
  if (!valid) {
    await prisma.supportStaff.update({
      where: { id: staffRow.id },
      data: { otpAttempts: { increment: 1 } },
    });
    throw new AppError("Invalid verification OTP code.", 401);
  }

  const { staff, permissionsList } = await resolveStaffEffectivePermissions(
    staffRow.id
  );
  const sessionToken = signSupportSessionToken({
    id: staff.id,
    email: staff.email,
    staffCode: staff.staffCode,
  });

  await prisma.supportStaff.update({
    where: { id: staffRow.id },
    data: {
      otpCodeHash: null,
      otpExpiresAt: null,
      otpAttempts: 0,
      lastLoginAt: new Date(),
      lastActiveAt: new Date(),
      availabilityStatus: "ONLINE",
    },
  });

  await logAction({
    actor: staff.id,
    actorRole: "staff",
    action: "SUPPORT_STAFF_MFA_LOGIN",
    targetType: "SupportStaff",
    targetId: staff.id,
    metadata: { email: staff.email, staffCode: staff.staffCode },
    ipAddress,
  });

  return {
    token: sessionToken,
    staff: {
      id: staffRow.id,
      staffCode: staffRow.staffCode,
      name: staffRow.name,
      email: staffRow.email,
      department: staffRow.department,
      role: staffRow.role,
      assignedCategories: staff.assignedCategories,
      status: staffRow.status,
      availabilityStatus: "ONLINE" as SupportPresenceStatus,
      mfaEnabled: staffRow.mfaEnabled,
      lastLoginAt: new Date().toISOString(),
    },
    permissions: permissionsList,
  };
};

export const getSupportStaffMe = async (staffId: string) => {
  await seedSupportDefaults();
  const { permissionsList } = await resolveStaffEffectivePermissions(staffId);
  const row = await prisma.supportStaff.findUnique({
    where: { id: staffId },
    select: {
      id: true,
      staffCode: true,
      name: true,
      email: true,
      assignedCategories: true,
      status: true,
      isActive: true,
      mfaEnabled: true,
      maxConcurrentTickets: true,
      availabilityStatus: true,
      lastActiveAt: true,
      lastLoginAt: true,
      createdAt: true,
      department: { select: { id: true, code: true, name: true } },
      role: { select: { id: true, code: true, name: true } },
    },
  });
  if (!row) {
    throw new AppError("Support staff record not found.", 404);
  }
  return { staff: row, permissions: permissionsList };
};

export const updateSupportPresence = async (
  staffId: string,
  status: unknown
) => {
  const normalized = String(status ?? "")
    .trim()
    .toUpperCase();
  if (
    normalized !== "ONLINE" &&
    normalized !== "BUSY" &&
    normalized !== "AWAY" &&
    normalized !== "OFFLINE"
  ) {
    throw new AppError("availabilityStatus must be ONLINE, BUSY, AWAY, or OFFLINE.", 400);
  }
  const updated = await prisma.supportStaff.update({
    where: { id: staffId },
    data: {
      availabilityStatus: normalized as SupportPresenceStatus,
      lastActiveAt: new Date(),
    },
    select: { id: true, availabilityStatus: true, lastActiveAt: true },
  });
  emitRealtimeEvent({
    event: "support_presence:updated",
    payload: { staffId, availabilityStatus: normalized },
    includeSupportStaff: true,
  });
  return updated;
};

export const updateOwnSupportPassword = async (
  staff: AuthenticatedSupportStaffContext,
  payload: { currentPassword?: unknown; newPassword?: unknown }
) => {
  const current =
    typeof payload.currentPassword === "string" ? payload.currentPassword : "";
  const nextPw =
    typeof payload.newPassword === "string" ? payload.newPassword : "";
  if (!current || nextPw.length < 8) {
    throw new AppError(
      "Current password and new password (min 8 chars) are required.",
      400
    );
  }
  const row = await prisma.supportStaff.findUnique({
    where: { id: staff.id },
    select: { id: true, passwordHash: true },
  });
  if (!row) throw new AppError("Account not found.", 404);
  const ok = await bcrypt.compare(current, row.passwordHash);
  if (!ok) throw new AppError("Current password is incorrect.", 401);
  const hash = await bcrypt.hash(nextPw, 10);
  await prisma.supportStaff.update({
    where: { id: staff.id },
    data: { passwordHash: hash },
  });
  await logAction({
    actor: staff.id,
    actorRole: "staff",
    action: "SUPPORT_STAFF_PASSWORD_CHANGED",
    targetType: "SupportStaff",
    targetId: staff.id,
  });
  return { updated: true };
};

export const logoutSupportStaff = async (
  staffId?: string,
  ipAddress: string | null = null
) => {
  if (staffId && isValidUuid(staffId)) {
    await prisma.supportStaff
      .update({
        where: { id: staffId },
        data: { availabilityStatus: "OFFLINE", lastActiveAt: new Date() },
      })
      .catch(() => undefined);
    await logAction({
      actor: staffId,
      actorRole: "staff",
      action: "SUPPORT_STAFF_LOGOUT",
      targetType: "SupportStaff",
      targetId: staffId,
      ipAddress,
    });
    emitRealtimeEvent({
      event: "support_presence:updated",
      payload: { staffId, availabilityStatus: "OFFLINE" },
      includeSupportStaff: true,
    });
  }
  return { loggedOut: true };
};
