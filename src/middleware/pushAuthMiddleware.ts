import type { PushOwnerRole } from "@prisma/client";
import type { Request, RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { getSupabaseAdminClient } from "../services/adminAuth.service.js";
import { getVendorById } from "../services/vendorAuth.service.js";
import { AppError } from "./errorHandler.js";
import { isValidUuid, type AdminRole } from "./vendorAdminMiddleware.js";

export type AuthenticatedPushPrincipal =
  | {
      ownerRole: Extract<PushOwnerRole, "vendor">;
      userId: string;
      vendorId: string;
      email: string;
    }
  | {
      ownerRole: Extract<PushOwnerRole, "admin">;
      userId: string;
      adminId: string;
      adminRole: AdminRole;
      email: string;
      supabaseUserId?: string;
    }
  | {
      ownerRole: Extract<PushOwnerRole, "client">;
      userId: string;
      clientId: string;
      email: string;
    };

declare global {
  namespace Express {
    interface Request {
      pushPrincipal?: AuthenticatedPushPrincipal;
    }
  }
}

const readCookie = (
  cookieHeader: string | undefined,
  name: string
): string | null => {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    if (part.slice(0, eq).trim() === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
};

const extractBearerOrAdminCookie = (req: Request): string | null => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const adminCookie = readCookie(req.headers.cookie, "moffin_admin_token");
  return adminCookie && adminCookie.trim() ? adminCookie.trim() : null;
};

const resolvePushPrincipal = async (
  req: Request
): Promise<AuthenticatedPushPrincipal> => {
  const token = extractBearerOrAdminCookie(req);
  if (!token) {
    throw new AppError("Authentication Bearer token is required.", 401);
  }

  // 1. Try backend-signed JWT (vendor, client, or admin)
  let decoded: {
    id?: string;
    role?: string;
    email?: string;
    purpose?: string;
  } | null = null;

  try {
    decoded = jwt.verify(token, env.jwtSecret) as {
      id?: string;
      role?: string;
      email?: string;
      purpose?: string;
    };
  } catch {
    decoded = null;
  }

  if (decoded) {
    if (decoded.purpose === "superadmin_otp_challenge") {
      throw new AppError("Complete OTP verification before continuing.", 401);
    }

    if (decoded.role === "vendor" && decoded.id && isValidUuid(decoded.id)) {
      const vendor = await getVendorById(decoded.id);
      if (!vendor) {
        throw new AppError("Vendor account not found.", 401);
      }
      if (!vendor.isActive) {
        throw new AppError("Your vendor account has been deactivated.", 403);
      }
      if (!vendor.isEmailVerified) {
        throw new AppError("Please verify your email address before continuing.", 403);
      }
      return {
        ownerRole: "vendor",
        userId: vendor.id,
        vendorId: vendor.id,
        email: vendor.email,
      };
    }

    if (decoded.role === "client" && decoded.id && isValidUuid(decoded.id)) {
      const client = await prisma.clientAccount.findUnique({
        where: { id: decoded.id },
        select: {
          id: true,
          email: true,
          status: true,
          isActive: true,
          isBlocked: true,
        },
      });
      if (!client) {
        throw new AppError("Client account not found.", 401);
      }
      if (client.isBlocked || client.status === "blocked") {
        throw new AppError("Your client account has been blocked.", 403);
      }
      if (!client.isActive || client.status === "inactive") {
        throw new AppError("Your client account is deactivated.", 403);
      }
      return {
        ownerRole: "client",
        userId: client.id,
        clientId: client.id,
        email: client.email,
      };
    }

    if (
      (decoded.role === "admin" || decoded.role === "super_admin") &&
      decoded.id &&
      isValidUuid(decoded.id)
    ) {
      const admin = await prisma.adminAccount.findUnique({
        where: { id: decoded.id },
        select: { id: true, email: true, role: true, isActive: true },
      });
      if (!admin) {
        throw new AppError("Administrator account not found.", 401);
      }
      if (!admin.isActive) {
        throw new AppError("Your administrator account has been deactivated.", 403);
      }
      if (admin.role !== "admin" && admin.role !== "super_admin") {
        throw new AppError("Forbidden. Administrator privileges required.", 403);
      }
      return {
        ownerRole: "admin",
        userId: admin.id,
        adminId: admin.id,
        adminRole: admin.role,
        email: admin.email,
      };
    }

    throw new AppError("Forbidden. Unsupported user role for notifications.", 403);
  }

  // 2. Fallback: Supabase Auth access token (verified server-side against PostgreSQL)
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw new AppError("Invalid or expired authentication token.", 401);
  }

  const supabaseAdmin = getSupabaseAdminClient();
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) {
    throw new AppError("Invalid or expired authentication token.", 401);
  }

  const supaEmail = data.user.email?.toLowerCase().trim() ?? "";
  const dbAdmin = await prisma.adminAccount.findFirst({
    where: {
      OR: [
        { supabaseUserId: data.user.id },
        ...(supaEmail ? [{ email: supaEmail }] : []),
      ],
    },
    select: {
      id: true,
      email: true,
      role: true,
      isActive: true,
      supabaseUserId: true,
    },
  });

  if (dbAdmin) {
    if (!dbAdmin.isActive) {
      throw new AppError("Your administrator account has been deactivated.", 403);
    }
    if (dbAdmin.role !== "admin" && dbAdmin.role !== "super_admin") {
      throw new AppError("Forbidden. Administrator privileges required.", 403);
    }
    return {
      ownerRole: "admin",
      userId: dbAdmin.id,
      adminId: dbAdmin.id,
      adminRole: dbAdmin.role,
      email: dbAdmin.email,
      supabaseUserId: data.user.id,
    };
  }

  throw new AppError(
    "Authenticated Supabase user is not mapped to an active Mofinn account.",
    403
  );
};

export const authenticatePushUser: RequestHandler = (req, _res, next) => {
  void resolvePushPrincipal(req)
    .then((principal) => {
      req.pushPrincipal = principal;
      next();
    })
    .catch(next);
};
