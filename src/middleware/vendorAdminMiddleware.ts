import type { Request, RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { getSupabaseAdminClient } from "../services/adminAuth.service.js";
import { AppError } from "./errorHandler.js";

export type AdminRole = "admin" | "super_admin";

export interface AuthenticatedAdminContext {
  id: string;
  role: AdminRole;
  email?: string;
  supabaseUserId?: string;
}

declare global {
  namespace Express {
    interface Request {
      admin?: AuthenticatedAdminContext;
    }
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isValidUuid = (value?: string | null): boolean =>
  Boolean(value && UUID_REGEX.test(value.trim()));

export const validateUuidParam =
  (paramName: string): RequestHandler =>
  (req, _res, next) => {
    const rawVal = req.params?.[paramName];
    if (typeof rawVal !== "string" || !isValidUuid(rawVal)) {
      return next(new AppError(`Invalid ${paramName} identifier.`, 400));
    }
    next();
  };

const readCookie = (cookieHeader: string | undefined, name: string): string | null => {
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

const extractTokenFromRequest = (req: Request): string | null => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookieToken = readCookie(req.headers.cookie, "moffin_admin_token");
  return cookieToken && cookieToken.trim() ? cookieToken.trim() : null;
};

export const parseAdminFromRequest = async (
  req: Request
): Promise<AuthenticatedAdminContext> => {
  const configuredApiKey = process.env.ADMIN_API_KEY?.trim();
  const providedApiKey = req.headers["x-admin-api-key"];
  if (
    configuredApiKey &&
    typeof providedApiKey === "string" &&
    providedApiKey.trim() === configuredApiKey
  ) {
    const requestedRole = req.headers["x-admin-role"];
    const role: AdminRole =
      requestedRole === "super_admin" ? "super_admin" : "admin";
    return { id: "admin-api-key", role };
  }

  const token = extractTokenFromRequest(req);
  if (!token) {
    throw new AppError("Access denied. Missing admin authorization token.", 401);
  }

  // 1. Try local backend-signed JWT (used in integration tests & internal tokens)
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as {
      id?: string;
      role?: string;
      email?: string;
      purpose?: string;
    };

    if (decoded.purpose === "superadmin_otp_challenge") {
      throw new AppError(
        "OTP verification required before accessing admin resources.",
        401
      );
    }

    if (decoded.role !== "admin" && decoded.role !== "super_admin") {
      throw new AppError("Forbidden. Admin privileges required.", 403);
    }

    if (decoded.id && isValidUuid(decoded.id)) {
      const dbAdmin = await prisma.adminAccount.findUnique({
        where: { id: decoded.id },
        select: { id: true, role: true, email: true, isActive: true },
      });
      if (dbAdmin) {
        if (!dbAdmin.isActive) {
          throw new AppError(
            "Your administrator account has been deactivated.",
            403
          );
        }
        if (dbAdmin.role !== "admin" && dbAdmin.role !== "super_admin") {
          throw new AppError("Forbidden. Admin privileges required.", 403);
        }
        return {
          id: dbAdmin.id,
          role: dbAdmin.role,
          email: dbAdmin.email,
        };
      }
    }

    return {
      id: decoded.id || "admin",
      role: decoded.role,
      email: decoded.email,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
  }

  // 2. Verify Supabase Auth JWT against Supabase + PostgreSQL AdminAccount
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw new AppError("Invalid or expired admin token.", 401);
  }

  const supabaseAdmin = getSupabaseAdminClient();
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) {
    throw new AppError("Invalid or expired admin token.", 401);
  }

  const email = data.user.email?.toLowerCase().trim() ?? "";
  const dbAdmin = await prisma.adminAccount.findFirst({
    where: {
      OR: [
        { supabaseUserId: data.user.id },
        ...(email ? [{ email }] : []),
      ],
    },
    select: {
      id: true,
      role: true,
      email: true,
      isActive: true,
      supabaseUserId: true,
    },
  });

  if (!dbAdmin) {
    throw new AppError(
      "Forbidden. Administrator record not found in PostgreSQL.",
      403
    );
  }
  if (!dbAdmin.isActive) {
    throw new AppError("Your administrator account has been deactivated.", 403);
  }
  if (dbAdmin.role !== "admin" && dbAdmin.role !== "super_admin") {
    throw new AppError("Forbidden. Admin privileges required.", 403);
  }

  return {
    id: dbAdmin.id,
    role: dbAdmin.role,
    email: dbAdmin.email,
    supabaseUserId: data.user.id,
  };
};

export const authenticateAdmin: RequestHandler = (req, _res, next) => {
  void parseAdminFromRequest(req)
    .then((admin) => {
      req.admin = admin;
      next();
    })
    .catch(next);
};

export const requireSuperAdmin: RequestHandler = (req, _res, next) => {
  const resolveAndCheck = req.admin
    ? Promise.resolve(req.admin)
    : parseAdminFromRequest(req);

  void resolveAndCheck
    .then((admin) => {
      if (admin.role !== "super_admin") {
        throw new AppError("Forbidden. SuperAdmin access required.", 403);
      }
      req.admin = admin;
      next();
    })
    .catch(next);
};
