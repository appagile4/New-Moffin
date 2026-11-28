import compression from "compression";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import adminVendorRoutes from "./routes/adminVendor.routes.js";
import fcfsAllocationRoutes from "./routes/fcfsAllocation.routes.js";
import healthRoutes from "./routes/health.routes.js";
import vendorRoutes from "./routes/vendor.routes.js";
import vendorAuthRoutes from "./routes/vendorAuth.routes.js";

const app = express();

app.set("trust proxy", 1);

app.use(helmet());
app.use(cors());
app.use(compression());

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests, please try again later.",
  },
});

app.use("/api", apiLimiter);
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

app.use("/api", healthRoutes);
app.use("/api/vendors", vendorAuthRoutes);
app.use("/api/auth/vendor", vendorAuthRoutes);
app.use("/api/vendors", vendorRoutes);
app.use("/api/admin", adminVendorRoutes);
app.use("/api/client", fcfsAllocationRoutes);
app.use("/api/fcfs", fcfsAllocationRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
