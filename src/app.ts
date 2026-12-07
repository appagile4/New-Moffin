import compression from "compression";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { buildAllowedOriginSet, isOriginAllowed } from "./config/cors.js";
import { AppError, errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import adminSupportRoutes from "./routes/adminSupport.routes.js";
import adminVendorRoutes from "./routes/adminVendor.routes.js";
import bloggerRoutes from "./routes/blogger.routes.js";
import clientRoutes from "./routes/client.routes.js";
import fcfsAllocationRoutes from "./routes/fcfsAllocation.routes.js";
import healthRoutes from "./routes/health.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import supportRoutes from "./routes/support.routes.js";
import vendorRoutes from "./routes/vendor.routes.js";
import vendorAuthRoutes from "./routes/vendorAuth.routes.js";
import websitePublicRoutes from "./routes/websitePublic.routes.js";

const app = express();

app.set("trust proxy", 1);

const allowedOrigins = buildAllowedOriginSet();

app.use(
  cors({
    origin: (origin, callback) => {
      if (isOriginAllowed(origin, allowedOrigins)) {
        callback(null, true);
        return;
      }
      callback(new AppError("Origin not allowed by CORS", 403));
    },
    credentials: true,
    exposedHeaders: ["Content-Disposition", "X-App-Version"],
  })
);
app.use(helmet());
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
app.use("/api/admin/support", adminSupportRoutes);
app.use("/api/admin", adminVendorRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/client", fcfsAllocationRoutes);
app.use("/api/fcfs", fcfsAllocationRoutes);
app.use("/api/website", websitePublicRoutes);
app.use("/api/blogger", bloggerRoutes);
app.use("/api/notifications", notificationRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
