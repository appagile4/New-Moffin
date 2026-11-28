import type { ErrorRequestHandler, RequestHandler } from "express";
import { env } from "../config/env.js";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode = 500,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.details = details;
  }
}

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const statusCode = err instanceof AppError ? err.statusCode : 500;
  const message =
    err instanceof AppError || env.nodeEnv === "development"
      ? err?.message || "Internal server error"
      : "Internal server error";

  if (statusCode >= 500) {
    console.error("Unhandled server error:", err?.message || "Unknown error");
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(err instanceof AppError && err.details ? { data: err.details } : {}),
  });
};
