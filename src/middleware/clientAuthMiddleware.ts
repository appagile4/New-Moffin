import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { AppError } from "./errorHandler.js";
import { isValidUuid } from "./vendorAdminMiddleware.js";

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

export const authenticateClient: RequestHandler = async (req, _res, next) => {
  try {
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

    req.client = {
      id: client.id,
      role: "client",
      email: client.email,
    };

    next();
  } catch (error) {
    next(error);
  }
};
