import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { AppError } from "./errorHandler.js";

export type AdminRole = "admin" | "super_admin";

export interface AuthenticatedAdminContext {
  id: string;
  role: AdminRole;
  email?: string;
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

const parseAdminFromRequest = (req: Parameters<RequestHandler>[0]): AuthenticatedAdminContext => {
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

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AppError("Access denied. Missing admin authorization token.", 401);
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError("Access denied. Admin token is missing.", 401);
  }

  let decoded: { id?: string; role?: string; email?: string };
  try {
    decoded = jwt.verify(token, env.jwtSecret) as {
      id?: string;
      role?: string;
      email?: string;
    };
  } catch {
    throw new AppError("Invalid or expired admin token.", 401);
  }

  if (decoded.role !== "admin" && decoded.role !== "super_admin") {
    throw new AppError("Forbidden. Admin privileges required.", 403);
  }

  return {
    id: decoded.id || "admin",
    role: decoded.role,
    email: decoded.email,
  };
};

export const authenticateAdmin: RequestHandler = (req, _res, next) => {
  try {
    req.admin = parseAdminFromRequest(req);
    next();
  } catch (error) {
    next(error);
  }
};

export const requireSuperAdmin: RequestHandler = (req, _res, next) => {
  try {
    const admin = req.admin ?? parseAdminFromRequest(req);
    if (admin.role !== "super_admin") {
      throw new AppError("Forbidden. SuperAdmin access required.", 403);
    }
    req.admin = admin;
    next();
  } catch (error) {
    next(error);
  }
};
