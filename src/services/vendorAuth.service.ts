import crypto from "node:crypto";
import type { Vendor } from "@prisma/client";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { AppError } from "../middleware/errorHandler.js";
import {
  destroyCloudinaryAsset,
  extractCloudinaryPublicId,
  uploadBufferToCloudinary,
} from "../utils/cloudinaryUpload.js";
import {
  DEFAULT_COUNTRY,
  resolvePhoneWithCountry,
} from "../utils/countryCodes.js";
import {
  type OtpEmailPurpose,
  sendVendorOtpEmail,
} from "./email.service.js";
import { recordVendorActivity } from "./financialAudit.service.js";

export type SanitizedVendor = Omit<
  Vendor,
  "passwordHash" | "otpCodeHash" | "otpExpiresAt" | "otpAttempts" | "otpLastSentAt"
>;

export interface VendorSignupInput {
  firstName?: string;
  lastName?: string;
  email?: string;
  password?: string;
  mobileNumber?: string;
  countryCode?: string;
  countryIso?: string;
  whatsappNumber?: string;
  whatsappCountryCode?: string;
  whatsappCountryIso?: string;
  telegramId?: string;
  profilePhoto?: string;
  document?: string;
}

export interface VendorLoginInput {
  email?: string;
  password?: string;
}

export interface VerifyVendorOtpInput {
  email?: string;
  otp?: string;
}

export interface ResendVendorOtpInput {
  email?: string;
}

export interface RegisterVendorPendingResult {
  requiresEmailVerification: true;
  email: string;
  vendor: SanitizedVendor;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
}

export interface ResendOtpResult {
  email: string;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
}

const sanitizeVendor = (vendor: Vendor): SanitizedVendor => {
  const {
    passwordHash: _passwordHash,
    otpCodeHash: _otpCodeHash,
    otpExpiresAt: _otpExpiresAt,
    otpAttempts: _otpAttempts,
    otpLastSentAt: _otpLastSentAt,
    ...safeVendor
  } = vendor;
  return safeVendor;
};

const signVendorToken = (vendor: Vendor): string => {
  return jwt.sign(
    { id: vendor.id, role: "vendor", email: vendor.email },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn as jwt.SignOptions["expiresIn"] }
  );
};

const hashOtpCode = (email: string, otp: string): string =>
  crypto
    .createHmac("sha256", env.jwtSecret)
    .update(`${email.trim().toLowerCase()}:${otp}`)
    .digest("hex");

const verifyOtpHash = (email: string, otp: string, storedHash: string): boolean => {
  const candidate = hashOtpCode(email, otp);
  const candidateBuf = Buffer.from(candidate, "hex");
  const storedBuf = Buffer.from(storedHash, "hex");
  if (candidateBuf.length === 0 || candidateBuf.length !== storedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(candidateBuf, storedBuf);
};

const generateOtpChallenge = (email: string) => {
  const otp = String(crypto.randomInt(100000, 1000000));
  const now = new Date();
  const otpExpiresAt = new Date(
    now.getTime() + env.otpExpiresMinutes * 60 * 1000
  );
  return {
    otp,
    otpCodeHash: hashOtpCode(email, otp),
    otpExpiresAt,
    otpLastSentAt: now,
  };
};

const validateEmail = (raw?: string): string => {
  const email = raw?.trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || !emailRegex.test(email)) {
    throw new AppError("Please provide a valid email address", 400);
  }
  return email;
};

const uploadVendorProfilePhotoBuffer = async (
  fileBuffer: Buffer
): Promise<{ secureUrl: string; publicId: string }> => {
  try {
    const uploadResult = await uploadBufferToCloudinary(
      fileBuffer,
      "moffin_vendors/profile_photos"
    );
    return {
      secureUrl: uploadResult.secure_url,
      publicId: uploadResult.public_id,
    };
  } catch (uploadErr) {
    throw new AppError(
      `Profile image upload failed: ${
        uploadErr instanceof Error ? uploadErr.message : "Unknown error"
      }`,
      500
    );
  }
};

export const registerVendorInDb = async (
  input: VendorSignupInput,
  profilePhotoBuffer?: Buffer
): Promise<RegisterVendorPendingResult> => {
  const firstName = input.firstName?.trim();
  const lastName = input.lastName?.trim();
  const rawEmail = validateEmail(input.email);
  const password = input.password;
  const mobileNumber = input.mobileNumber?.trim();

  if (!firstName || !lastName || !password || !mobileNumber) {
    throw new AppError(
      "Please provide all required fields (firstName, lastName, email, password, mobileNumber)",
      400
    );
  }

  if (password.length < 6) {
    throw new AppError("Password must be at least 6 characters long", 400);
  }

  const mobileResolved = resolvePhoneWithCountry({
    rawNumber: mobileNumber,
    countryIso: input.countryIso,
    countryCode: input.countryCode,
    defaultCountry: DEFAULT_COUNTRY,
    label: "mobile number",
  });

  const whatsappResolved =
    input.whatsappNumber && input.whatsappNumber.trim()
      ? resolvePhoneWithCountry({
          rawNumber: input.whatsappNumber.trim(),
          countryIso: input.whatsappCountryIso,
          countryCode: input.whatsappCountryCode,
          defaultCountry: mobileResolved.country,
          label: "WhatsApp number",
        })
      : null;

  const existingEmail = await prisma.vendor.findUnique({
    where: { email: rawEmail },
  });
  if (existingEmail && existingEmail.isEmailVerified) {
    throw new AppError("A vendor with this email address already exists", 409);
  }

  const existingMobile = await prisma.vendor.findFirst({
    where: {
      ...(existingEmail && !existingEmail.isEmailVerified
        ? { id: { not: existingEmail.id } }
        : {}),
      OR: [
        { mobileNumber: mobileResolved.e164 },
        { mobileNumber: mobileResolved.spaced },
        { mobileNumber: mobileResolved.localDigits },
        {
          localMobileNumber: mobileResolved.localDigits,
          countryIso: mobileResolved.country.iso2,
        },
      ],
    },
    select: { id: true },
  });
  if (existingMobile) {
    throw new AppError("A vendor with this mobile number already exists", 409);
  }

  let uploadedPhoto: { secureUrl: string; publicId: string } | null = null;
  let finalProfilePhoto =
    input.profilePhoto?.trim() || existingEmail?.profilePhoto || null;
  if (profilePhotoBuffer) {
    uploadedPhoto = await uploadVendorProfilePhotoBuffer(profilePhotoBuffer);
    finalProfilePhoto = uploadedPhoto.secureUrl;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const challenge = generateOtpChallenge(rawEmail);

  const vendorFields = {
    firstName,
    lastName,
    email: rawEmail,
    passwordHash,
    mobileNumber: mobileResolved.e164,
    localMobileNumber: mobileResolved.localDigits,
    countryCode: mobileResolved.country.dialCode,
    countryIso: mobileResolved.country.iso2,
    countryName: mobileResolved.country.name,
    whatsappNumber: whatsappResolved ? whatsappResolved.e164 : null,
    localWhatsappNumber: whatsappResolved ? whatsappResolved.localDigits : null,
    whatsappCountryCode: whatsappResolved
      ? whatsappResolved.country.dialCode
      : null,
    whatsappCountryIso: whatsappResolved
      ? whatsappResolved.country.iso2
      : null,
    telegramId: input.telegramId?.trim() || null,
    profilePhoto: finalProfilePhoto,
    document: input.document?.trim() || null,
    verificationStatus: "pending" as const,
    isActive: true,
    isEmailVerified: false,
    emailVerifiedAt: null,
    otpCodeHash: challenge.otpCodeHash,
    otpExpiresAt: challenge.otpExpiresAt,
    otpAttempts: 0,
    otpLastSentAt: challenge.otpLastSentAt,
  };

  const savedVendor =
    existingEmail && !existingEmail.isEmailVerified
      ? await prisma.vendor.update({
          where: { id: existingEmail.id },
          data: vendorFields,
        })
      : await prisma.vendor.create({
          data: vendorFields,
        });

  try {
    await sendVendorOtpEmail({
      toEmail: rawEmail,
      firstName,
      otp: challenge.otp,
      expiresInMinutes: env.otpExpiresMinutes,
    });
  } catch (mailError) {
    if (uploadedPhoto) {
      await destroyCloudinaryAsset(uploadedPhoto.publicId);
    }
    if (!existingEmail) {
      await prisma.vendor
        .delete({ where: { id: savedVendor.id } })
        .catch(() => undefined);
    }
    throw new AppError(
      `Failed to send verification OTP email: ${
        mailError instanceof Error ? mailError.message : "SMTP error"
      }`,
      502
    );
  }

  return {
    requiresEmailVerification: true,
    email: savedVendor.email,
    vendor: sanitizeVendor(savedVendor),
    expiresInSeconds: env.otpExpiresMinutes * 60,
    resendCooldownSeconds: env.otpResendCooldownSeconds,
  };
};

const validateSubmittedVendorOtp = async (
  vendor: Vendor,
  email: string,
  rawOtp?: string
): Promise<void> => {
  const otp = rawOtp?.trim();
  if (!otp || !/^\d{6}$/.test(otp)) {
    throw new AppError(
      "Please enter the 6-digit numeric OTP sent to your email",
      400
    );
  }

  if (!vendor.otpCodeHash || !vendor.otpExpiresAt) {
    throw new AppError(
      "No active OTP found. Please request a new OTP.",
      400
    );
  }

  if (vendor.otpExpiresAt.getTime() < Date.now()) {
    throw new AppError(
      "Your OTP has expired. Please request a new OTP.",
      400
    );
  }

  if (vendor.otpAttempts >= env.otpMaxAttempts) {
    throw new AppError(
      "Too many incorrect OTP attempts. Please request a new OTP.",
      429
    );
  }

  const isMatch = verifyOtpHash(email, otp, vendor.otpCodeHash);
  if (!isMatch) {
    const updatedAttempts = vendor.otpAttempts + 1;
    await prisma.vendor.update({
      where: { id: vendor.id },
      data: { otpAttempts: updatedAttempts },
    });

    const remaining = Math.max(0, env.otpMaxAttempts - updatedAttempts);
    if (remaining === 0) {
      throw new AppError(
        "Too many incorrect OTP attempts. Please request a new OTP.",
        429
      );
    }

    throw new AppError(
      `Invalid OTP code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
      400
    );
  }
};

const issueAndSendOtpToVendor = async (
  vendor: Vendor,
  purpose: OtpEmailPurpose
): Promise<ResendOtpResult> => {
  if (vendor.otpLastSentAt) {
    const elapsedMs = Date.now() - vendor.otpLastSentAt.getTime();
    const cooldownMs = env.otpResendCooldownSeconds * 1000;
    if (elapsedMs < cooldownMs) {
      const waitSeconds = Math.ceil((cooldownMs - elapsedMs) / 1000);
      throw new AppError(
        `Please wait ${waitSeconds}s before requesting another OTP`,
        429
      );
    }
  }

  const challenge = generateOtpChallenge(vendor.email);
  const previousState = {
    otpCodeHash: vendor.otpCodeHash,
    otpExpiresAt: vendor.otpExpiresAt,
    otpAttempts: vendor.otpAttempts,
    otpLastSentAt: vendor.otpLastSentAt,
  };

  await prisma.vendor.update({
    where: { id: vendor.id },
    data: {
      otpCodeHash: challenge.otpCodeHash,
      otpExpiresAt: challenge.otpExpiresAt,
      otpAttempts: 0,
      otpLastSentAt: challenge.otpLastSentAt,
    },
  });

  try {
    await sendVendorOtpEmail({
      toEmail: vendor.email,
      firstName: vendor.firstName,
      otp: challenge.otp,
      expiresInMinutes: env.otpExpiresMinutes,
      purpose,
    });
  } catch (mailError) {
    await prisma.vendor
      .update({
        where: { id: vendor.id },
        data: previousState,
      })
      .catch(() => undefined);

    throw new AppError(
      `Failed to send ${purpose === "login" ? "login" : "verification"} OTP email: ${
        mailError instanceof Error ? mailError.message : "SMTP error"
      }`,
      502
    );
  }

  return {
    email: vendor.email,
    expiresInSeconds: env.otpExpiresMinutes * 60,
    resendCooldownSeconds: env.otpResendCooldownSeconds,
  };
};

export const verifyVendorOtpInDb = async (
  input: VerifyVendorOtpInput
): Promise<{ vendor: SanitizedVendor; token: string }> => {
  const email = validateEmail(input.email);

  const vendor = await prisma.vendor.findUnique({
    where: { email },
  });

  if (!vendor) {
    throw new AppError("No account found with this email address", 404);
  }

  if (vendor.isEmailVerified) {
    throw new AppError("This email address is already verified. Please sign in.", 400);
  }

  if (!vendor.isActive) {
    throw new AppError(
      "Your account has been deactivated. Please contact support.",
      403
    );
  }

  await validateSubmittedVendorOtp(vendor, email, input.otp);

  const verifiedVendor = await prisma.vendor.update({
    where: { id: vendor.id },
    data: {
      isEmailVerified: true,
      emailVerifiedAt: new Date(),
      otpCodeHash: null,
      otpExpiresAt: null,
      otpAttempts: 0,
    },
  });

  const token = signVendorToken(verifiedVendor);
  return {
    vendor: sanitizeVendor(verifiedVendor),
    token,
  };
};

export const resendVendorOtpInDb = async (
  input: ResendVendorOtpInput
): Promise<ResendOtpResult> => {
  const email = validateEmail(input.email);

  const vendor = await prisma.vendor.findUnique({
    where: { email },
  });

  if (!vendor) {
    throw new AppError("No account found with this email address", 404);
  }

  if (vendor.isEmailVerified) {
    throw new AppError("This email address is already verified. Please sign in.", 400);
  }

  if (!vendor.isActive) {
    throw new AppError(
      "Your account has been deactivated. Please contact support.",
      403
    );
  }

  return issueAndSendOtpToVendor(vendor, "verification");
};

export const requestVendorLoginOtpInDb = async (
  input: ResendVendorOtpInput
): Promise<ResendOtpResult> => {
  const email = validateEmail(input.email);

  const vendor = await prisma.vendor.findUnique({
    where: { email },
  });

  if (!vendor) {
    throw new AppError("No vendor account found with this email address", 404);
  }

  if (!vendor.isActive) {
    throw new AppError(
      "Your account has been deactivated. Please contact support.",
      403
    );
  }

  if (!vendor.isEmailVerified) {
    throw new AppError(
      "Please verify your email address with OTP before using Login with OTP.",
      403,
      {
        requiresEmailVerification: true,
        email: vendor.email,
      }
    );
  }

  return issueAndSendOtpToVendor(vendor, "login");
};

export const verifyVendorLoginOtpInDb = async (
  input: VerifyVendorOtpInput
): Promise<{ vendor: SanitizedVendor; token: string }> => {
  const email = validateEmail(input.email);

  const vendor = await prisma.vendor.findUnique({
    where: { email },
  });

  if (!vendor) {
    throw new AppError("No vendor account found with this email address", 404);
  }

  if (!vendor.isActive) {
    throw new AppError(
      "Your account has been deactivated. Please contact support.",
      403
    );
  }

  if (!vendor.isEmailVerified) {
    throw new AppError(
      "Please verify your email address with OTP before using Login with OTP.",
      403,
      {
        requiresEmailVerification: true,
        email: vendor.email,
      }
    );
  }

  await validateSubmittedVendorOtp(vendor, email, input.otp);

  const updatedVendor = await prisma.vendor.update({
    where: { id: vendor.id },
    data: {
      otpCodeHash: null,
      otpExpiresAt: null,
      otpAttempts: 0,
    },
  });

  const token = signVendorToken(updatedVendor);
  return {
    vendor: sanitizeVendor(updatedVendor),
    token,
  };
};

export const loginVendorInDb = async (
  input: VendorLoginInput
): Promise<{ vendor: SanitizedVendor; token: string }> => {
  const email = input.email?.trim().toLowerCase();
  const password = input.password;

  if (!email || !password) {
    throw new AppError("Please provide both email and password", 400);
  }

  const vendor = await prisma.vendor.findUnique({
    where: { email },
  });

  if (!vendor) {
    throw new AppError("Invalid email or password credentials", 401);
  }

  if (!vendor.isActive) {
    throw new AppError(
      "Your account has been deactivated. Please contact support.",
      403
    );
  }

  const isPasswordValid = await bcrypt.compare(password, vendor.passwordHash);
  if (!isPasswordValid) {
    throw new AppError("Invalid email or password credentials", 401);
  }

  if (!vendor.isEmailVerified) {
    throw new AppError(
      "Please verify your email address with OTP before signing in.",
      403,
      {
        requiresEmailVerification: true,
        email: vendor.email,
      }
    );
  }

  const token = signVendorToken(vendor);
  void recordVendorActivity({
    vendorId: vendor.id,
    actorId: vendor.id,
    actorRole: "vendor",
    actorName: `${vendor.firstName} ${vendor.lastName}`.trim(),
    eventType: "VENDOR_LOGIN",
    summary: `Vendor signed in (${vendor.email})`,
    entityType: "Vendor",
    entityId: vendor.id,
  });
  return {
    vendor: sanitizeVendor(vendor),
    token,
  };
};

export const updateVendorProfilePhotoInDb = async (
  vendorId: string,
  fileBuffer?: Buffer
): Promise<SanitizedVendor> => {
  if (!fileBuffer || fileBuffer.length === 0) {
    throw new AppError("Please select an image file to upload", 400);
  }

  const existing = await prisma.vendor.findUnique({
    where: { id: vendorId },
    select: { id: true, profilePhoto: true },
  });
  if (!existing) {
    throw new AppError("Vendor account not found", 404);
  }

  const uploaded = await uploadVendorProfilePhotoBuffer(fileBuffer);
  const previousPublicId = extractCloudinaryPublicId(existing.profilePhoto);

  try {
    const updatedVendor = await prisma.vendor.update({
      where: { id: vendorId },
      data: { profilePhoto: uploaded.secureUrl },
    });

    if (previousPublicId && previousPublicId !== uploaded.publicId) {
      await destroyCloudinaryAsset(previousPublicId);
    }

    return sanitizeVendor(updatedVendor);
  } catch (dbErr) {
    await destroyCloudinaryAsset(uploaded.publicId);
    throw dbErr;
  }
};

export const getVendorById = async (
  vendorId: string
): Promise<SanitizedVendor | null> => {
  const vendor = await prisma.vendor.findUnique({
    where: { id: vendorId },
  });
  return vendor ? sanitizeVendor(vendor) : null;
};
