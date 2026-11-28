import { Router } from "express";
import { verifyDatabaseConnection } from "../config/database.js";
import { env } from "../config/env.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Moffin Main Backend is running",
    environment: env.nodeEnv,
    port: env.port,
  });
});

router.get(
  "/health/database",
  asyncHandler(async (_req, res) => {
    try {
      await verifyDatabaseConnection();
      res.status(200).json({
        success: true,
        message: "PostgreSQL database connection is healthy",
      });
    } catch {
      res.status(503).json({
        success: false,
        message: "PostgreSQL database connection failed",
      });
    }
  })
);

export default router;
