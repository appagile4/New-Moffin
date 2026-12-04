import compression from "compression";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import adminVendorRoutes from "./routes/adminVendor.routes.js";
import bloggerRoutes from "./routes/blogger.routes.js";
import clientRoutes from "./routes/client.routes.js";
import fcfsAllocationRoutes from "./routes/fcfsAllocation.routes.js";
import healthRoutes from "./routes/health.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import vendorRoutes from "./routes/vendor.routes.js";
import vendorAuthRoutes from "./routes/vendorAuth.routes.js";
import websitePublicRoutes from "./routes/websitePublic.routes.js";

const app = express();

app.set("trust proxy", 1);

const allowedOrigins = new Set(
  [
    process.env.ADMIN_WEB_URL,
    process.env.CLIENT_URL,
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:3001",
    "http://127.0.0.1:3001",
  ].filter((v): v is string => Boolean(v && v.trim()))
);

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin) || process.env.NODE_ENV !== "production") {
        callback(null, true);
        return;
      }
      callback(new Error("Origin not allowed by CORS"));
    },
    credentials: true,
  })
);
app.use(compression());

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 1000,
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
app.use("/api/auth/client", clientRoutes);
app.use("/api/client", clientRoutes);
app.use("/api/admin", adminVendorRoutes);
app.use("/api/client", fcfsAllocationRoutes);
app.use("/api/fcfs", fcfsAllocationRoutes);
app.use("/api/website", websitePublicRoutes);
app.use("/api/blogger", bloggerRoutes);
app.use("/api/notifications", notificationRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
