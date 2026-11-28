import type { Request, Response } from "express";
import { AppError } from "../middleware/errorHandler.js";

export const requireVendorId = (req: Request): string => {
  const vendorId = req.vendor?.id;
  if (!vendorId) {
    throw new AppError("Authentication required. Vendor context missing.", 401);
  }
  return vendorId;
};

export const requireAdminId = (req: Request): string => {
  const adminId = req.admin?.id;
  if (!adminId) {
    throw new AppError("Admin authentication required.", 401);
  }
  return adminId;
};

export const sendSuccess = (
  res: Response,
  statusCode: number,
  message: string,
  data: unknown = {}
): void => {
  res.status(statusCode).json({
    success: true,
    message,
    data,
  });
};
