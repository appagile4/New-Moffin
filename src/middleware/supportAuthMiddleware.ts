import type { Request, RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { ALL_SUPPORT_PERMISSION_KEYS } from "../constants/supportRbac.js";
import { getVendorById } from "../services/vendorAuth.service.js";
import { AppError } from "./errorHandler.js";
import { isValidUuid, parseAdminFromRequest } from "./vendorAdminMiddleware.js";

export const SUPPORT_ACCESS_COOKIE = "moffin_support_token";

export interface AuthenticatedSupportStaffContext {
  kind: "support_staff";
  id: string;
  staffCode: string;
  name: string;
  email: string;
  departmentId: string | null;
  departmentCode: string | null;
  roleId: string | null;
  roleCode: string | null;
  assignedCategories: string[];
  permissions: Set<string>;
}

export type SupportPrincipalContext =
  | {
      kind: "super_admin";
      id: string;
      name: string;
      email: string;
      permissions: Set<string>;
    }
  | {
      kind: "admin";
      id: string;
      name: string;
      email: string;
      permissions: Set<string>;
    }
  | AuthenticatedSupportStaffContext
  | {
      kind: "vendor";
      id: string;
      name: string;
      email: string;
    }
  | {
      kind: "client";
      id: string;
      name: string;
      email: string;
    };

declare global {
  namespace Express {
    interface Request {
      supportStaff?: AuthenticatedSupportStaffContext;
      supportActor?: SupportPrincipalContext;
    }
  }
}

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

const extractBearerOrCookie = (req: Request, cookieName: string): string | null => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const raw = authHeader.slice(7).trim();
    if (raw) return raw;
  }
  const cookieVal = readCookie(req.headers.cookie, cookieName);
  return cookieVal && cookieVal.trim() ? cookieVal.trim() : null;
};

export const resolveStaffEffectivePermissions = async (
  staffId: string
): Promise<{
  staff: AuthenticatedSupportStaffContext;
  permissionsList: string[];
}> => {
  const row = await prisma.supportStaff.findUnique({
    where: { id: staffId },
    include: {
      department: { select: { id: true, code: true, isActive: true } },
      role: {
        select: {
          id: true,
          code: true,
          isActive: true,
          permissions: {
            include: {
              permission: { select: { key: true } },
            },
          },
        },
      },
      permissions: {
        include: {
          permission: { select: { key: true } },
        },
      },
    },
  });

  if (!row || !row.isActive || row.status !== "ACTIVE") {
    throw new AppError("Support staff account is inactive or suspended.", 403);
  }

  const effective = new Set<string>();

  if (row.role?.isActive) {
    for (const rp of row.role.permissions) {
      if (rp.permission?.key) {
        effective.add(rp.permission.key);
      }
    }
  }

  for (const sp of row.permissions) {
    const key = sp.permission?.key;
    if (!key) continue;
    if (sp.granted) {
      effective.add(key);
    } else {
      effective.delete(key);
    }
  }

  const assignedCategories = Array.isArray(row.assignedCategories)
    ? row.assignedCategories.map((item) => String(item)).filter(Boolean)
    : [];

  return {
    staff: {
      kind: "support_staff",
      id: row.id,
      staffCode: row.staffCode,
      name: row.name,
      email: row.email,
      departmentId: row.department?.id ?? row.departmentId ?? null,
      departmentCode: row.department?.code ?? null,
      roleId: row.role?.id ?? row.roleId ?? null,
      roleCode: row.role?.code ?? null,
      assignedCategories,
      permissions: effective,
    },
    permissionsList: Array.from(effective).sort(),
  };
};

export const parseSupportStaffFromRequest = async (
  req: Request
): Promise<AuthenticatedSupportStaffContext> => {
  const token = extractBearerOrCookie(req, SUPPORT_ACCESS_COOKIE);
  if (!token) {
    throw new AppError("Support staff authorization token required.", 401);
  }

  let decoded: {
    id?: string;
    role?: string;
    email?: string;
    purpose?: string;
  };
  try {
    decoded = jwt.verify(token, env.jwtSecret) as typeof decoded;
  } catch {
    throw new AppError("Invalid or expired support staff session.", 401);
  }

  if (decoded.purpose === "support_mfa_challenge") {
    throw new AppError("MFA verification required before accessing Support Portal.", 401);
  }

  if (decoded.role !== "support_staff" || !decoded.id || !isValidUuid(decoded.id)) {
    throw new AppError("Forbidden. Valid Support Staff token required.", 403);
  }

  const { staff } = await resolveStaffEffectivePermissions(decoded.id);
  return staff;
};

export const authenticateSupportStaff: RequestHandler = async (req, _res, next) => {
  try {
    const staff = await parseSupportStaffFromRequest(req);
    req.supportStaff = staff;
    req.supportActor = staff;
    next();
  } catch (err) {
    next(err);
  }
};

export const authenticateSupportActor: RequestHandler = async (req, _res, next) => {
  try {
    // 1. Try Support Staff token if moffin_support_token cookie present or Bearer is support_staff
    const bearer = extractBearerOrCookie(req, SUPPORT_ACCESS_COOKIE);
    if (bearer) {
      try {
        const decoded = jwt.verify(bearer, env.jwtSecret) as {
          id?: string;
          role?: string;
          purpose?: string;
        };
        if (decoded.role === "support_staff") {
          if (decoded.purpose === "support_mfa_challenge") {
            return next(new AppError("MFA verification required.", 401));
          }
          if (!decoded.id || !isValidUuid(decoded.id)) {
            return next(new AppError("Invalid support staff token.", 401));
          }
          const { staff } = await resolveStaffEffectivePermissions(decoded.id);
          req.supportStaff = staff;
          req.supportActor = staff;
          return next();
        }
      } catch (err) {
        if (err instanceof AppError) return next(err);
      }
    }

    // 2. Try Admin / SuperAdmin token/cookie
    const admin = await parseAdminFromRequest(req);
    const dbAdmin =
      admin.id && isValidUuid(admin.id)
        ? await prisma.adminAccount.findUnique({
            where: { id: admin.id },
            select: { name: true, email: true },
          })
        : null;

    if (admin.role === "super_admin") {
      req.admin = admin;
      req.supportActor = {
        kind: "super_admin",
        id: admin.id,
        name: dbAdmin?.name || "Super Admin",
        email: dbAdmin?.email || admin.email || "",
        permissions: new Set(ALL_SUPPORT_PERMISSION_KEYS),
      };
      return next();
    }

    req.admin = admin;
    req.supportActor = {
      kind: "admin",
      id: admin.id,
      name: dbAdmin?.name || "Admin",
      email: dbAdmin?.email || admin.email || "",
      permissions: new Set(ALL_SUPPORT_PERMISSION_KEYS),
    };
    return next();
  } catch (err) {
    next(err);
  }
};

export const authenticateSupportUserOrAgent: RequestHandler = async (
  req,
  _res,
  next
) => {
  try {
    // 1. Try Bearer / JWT for vendor, client, or support_staff first
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : null;

    if (bearerToken) {
      try {
        const decoded = jwt.verify(bearerToken, env.jwtSecret) as {
          id?: string;
          role?: string;
          email?: string;
          purpose?: string;
        };

        if (decoded.role === "support_staff") {
          if (decoded.purpose === "support_mfa_challenge") {
            return next(new AppError("MFA verification required.", 401));
          }
          if (!decoded.id || !isValidUuid(decoded.id)) {
            return next(new AppError("Invalid support staff token.", 401));
          }
          const { staff } = await resolveStaffEffectivePermissions(decoded.id);
          req.supportStaff = staff;
          req.supportActor = staff;
          return next();
        }

        if (decoded.role === "vendor" && decoded.id) {
          const vendor = await getVendorById(decoded.id);
          if (!vendor || !vendor.isActive || !vendor.isEmailVerified) {
            return next(new AppError("Vendor account is inactive or unverified.", 403));
          }
          req.supportActor = {
            kind: "vendor",
            id: vendor.id,
            name: `${vendor.firstName} ${vendor.lastName}`.trim() || vendor.email,
            email: vendor.email,
          };
          return next();
        }

        if (decoded.role === "client" && decoded.id && isValidUuid(decoded.id)) {
          const client = await prisma.clientAccount.findUnique({
            where: { id: decoded.id },
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              status: true,
              isActive: true,
              isBlocked: true,
            },
          });
          if (!client || client.isBlocked || !client.isActive || client.status !== "active") {
            return next(new AppError("Client account is inactive or blocked.", 403));
          }
          req.supportActor = {
            kind: "client",
            id: client.id,
            name: `${client.firstName} ${client.lastName}`.trim() || client.email,
            email: client.email,
          };
          return next();
        }
      } catch (err) {
        if (err instanceof AppError) return next(err);
      }
    }

    // 2. Fallback to Support Cookie if present
    const supportCookie = readCookie(req.headers.cookie, SUPPORT_ACCESS_COOKIE);
    if (supportCookie) {
      const staff = await parseSupportStaffFromRequest(req);
      req.supportStaff = staff;
      req.supportActor = staff;
      return next();
    }

    // 3. Fallback to Admin / SuperAdmin cookie or Supabase Bearer
    const admin = await parseAdminFromRequest(req);
    const dbAdmin =
      admin.id && isValidUuid(admin.id)
        ? await prisma.adminAccount.findUnique({
            where: { id: admin.id },
            select: { name: true, email: true },
          })
        : null;

    req.admin = admin;
    req.supportActor = {
      kind: admin.role === "super_admin" ? "super_admin" : "admin",
      id: admin.id,
      name: dbAdmin?.name || (admin.role === "super_admin" ? "Super Admin" : "Admin"),
      email: dbAdmin?.email || admin.email || "",
      permissions: new Set(ALL_SUPPORT_PERMISSION_KEYS),
    };
    return next();
  } catch (err) {
    next(err);
  }
};

export const actorHasPermission = (
  actor: SupportPrincipalContext | undefined,
  key: string
): boolean => {
  if (!actor) return false;
  if (actor.kind === "super_admin" || actor.kind === "admin") return true;
  if (actor.kind === "support_staff") return actor.permissions.has(key);
  return false;
};

export const requirePermission =
  (...requiredKeys: string[]): RequestHandler =>
  (req, _res, next) => {
    const actor = req.supportActor;
    if (!actor) {
      return next(new AppError("Authentication required.", 401));
    }
    if (actor.kind === "super_admin" || actor.kind === "admin") {
      return next();
    }
    if (actor.kind !== "support_staff") {
      return next(new AppError("Forbidden. Support privileges required.", 403));
    }
    const missing = requiredKeys.filter((k) => !actor.permissions.has(k));
    if (missing.length > 0) {
      return next(
        new AppError(
          `Forbidden. Missing required support permission: ${missing.join(", ")}`,
          403
        )
      );
    }
    next();
  };

export const requireAnyPermission =
  (...candidateKeys: string[]): RequestHandler =>
  (req, _res, next) => {
    const actor = req.supportActor;
    if (!actor) {
      return next(new AppError("Authentication required.", 401));
    }
    if (actor.kind === "super_admin" || actor.kind === "admin") {
      return next();
    }
    if (actor.kind !== "support_staff") {
      return next(new AppError("Forbidden. Support privileges required.", 403));
    }
    if (!candidateKeys.some((k) => actor.permissions.has(k))) {
      return next(
        new AppError(
          `Forbidden. Requires one of permissions: ${candidateKeys.join(", ")}`,
          403
        )
      );
    }
    next();
  };
