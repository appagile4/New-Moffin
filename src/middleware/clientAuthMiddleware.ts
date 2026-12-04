import type { Request, RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { AppError } from "./errorHandler.js";
import { isValidUuid, parseAdminFromRequest } from "./vendorAdminMiddleware.js";

export interface AuthenticatedClientContext {
  id: string;
  role: "client";
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      client?: AuthenticatedClientContext;
    }
  }
}

const authenticateClientFromRequest = async (
  req: Request
): Promise<AuthenticatedClientContext> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AppError("Access denied. Missing client authorization token.", 401);
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError("Access denied. Client token is missing.", 401);
  }

  let decoded: { id?: string; role?: string; email?: string };
  try {
    decoded = jwt.verify(token, env.jwtSecret) as {
      id?: string;
      role?: string;
      email?: string;
    };
  } catch {
    throw new AppError("Invalid or expired client token.", 401);
  }

  if (decoded.role !== "client" || !decoded.id || !isValidUuid(decoded.id)) {
    throw new AppError("Forbidden. Client privileges required.", 403);
  }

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
    throw new AppError("Your account has been blocked. Please contact support.", 403);
  }

  if (!client.isActive || client.status === "inactive") {
    throw new AppError("Your account is deactivated. Please contact support.", 403);
  }

  return {
    id: client.id,
    role: "client",
    email: client.email,
  };
};

export const authenticateClient: RequestHandler = async (req, _res, next) => {
  try {
    req.client = await authenticateClientFromRequest(req);
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Allows either a verified Client JWT (scoped to their own clientId) or a verified Admin/SuperAdmin.
 */
export const authenticateClientOrAdmin: RequestHandler = async (
  req,
  _res,
  next
) => {
  try {
    try {
      req.admin = await parseAdminFromRequest(req);
      return next();
    } catch (adminErr) {
      // Only fall back to client JWT if request wasn't explicitly a blocked/inactive admin
      try {
        req.client = await authenticateClientFromRequest(req);
        return next();
      } catch (clientErr) {
        if (
          adminErr instanceof AppError &&
          (adminErr.statusCode === 403 ||
            adminErr.message.includes("OTP verification required"))
        ) {
          throw adminErr;
        }
        throw clientErr instanceof AppError
          ? clientErr
          : new AppError(
              "Authentication required. Provide a valid Client or Admin token.",
              401
            );
      }
    }
  } catch (error) {
    next(error);
  }
};
