import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import {
  getVendorById,
  type SanitizedVendor,
} from "../services/vendorAuth.service.js";
import { AppError } from "./errorHandler.js";

interface VendorJwtPayload {
  id: string;
  role: string;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      vendor?: SanitizedVendor;
    }
  }
}

export const authenticateVendor: RequestHandler = async (req, _res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AppError("Access denied. Missing or invalid Bearer token.", 401);
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError("Access denied. Token is missing.", 401);
    }

    let decoded: VendorJwtPayload;
    try {
      decoded = jwt.verify(token, env.jwtSecret) as VendorJwtPayload;
    } catch {
      throw new AppError("Invalid or expired authentication token.", 401);
    }

    if (!decoded?.id || decoded.role !== "vendor") {
      throw new AppError("Forbidden. Vendor authentication required.", 403);
    }

    const vendor = await getVendorById(decoded.id);
    if (!vendor) {
      throw new AppError("Vendor account not found.", 404);
    }

    if (!vendor.isActive) {
      throw new AppError(
        "Your vendor account has been deactivated. Please contact support.",
        403
      );
    }

    if (!vendor.isEmailVerified) {
      throw new AppError(
        "Please verify your email address with OTP before continuing.",
        403,
        {
          requiresEmailVerification: true,
          email: vendor.email,
        }
      );
    }

    req.vendor = vendor;
    next();
  } catch (err) {
    next(err);
  }
};
