import { Router } from "express";
import rateLimit from "express-rate-limit";
import * as notificationController from "../controllers/notification.controller.js";
import { authenticatePushUser } from "../middleware/pushAuthMiddleware.js";
import {
  authenticateAdmin,
  requireSuperAdmin,
  validateUuidParam,
} from "../middleware/vendorAdminMiddleware.js";

const router = Router();

const broadcastLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many broadcast requests submitted. Please try again shortly.",
  },
});

router.post(
  "/register-token",
  authenticatePushUser,
  notificationController.registerToken
);
router.delete(
  "/unregister-token",
  authenticatePushUser,
  notificationController.unregisterToken
);

router.get("/", authenticatePushUser, notificationController.getNotifications);
router.get(
  "/unread-count",
  authenticatePushUser,
  notificationController.getUnreadCount
);
router.patch(
  "/read-all",
  authenticatePushUser,
  notificationController.markAllRead
);
router.get(
  "/:id",
  authenticatePushUser,
  validateUuidParam("id"),
  notificationController.getNotificationById
);
router.patch(
  "/:id/read",
  authenticatePushUser,
  validateUuidParam("id"),
  notificationController.markOneRead
);
router.delete(
  "/:id",
  authenticatePushUser,
  validateUuidParam("id"),
  notificationController.deleteNotification
);

// Super Admin Broadcast & Direct Push Endpoints
router.post(
  ["/broadcast", "/admin/broadcast"],
  authenticateAdmin,
  requireSuperAdmin,
  broadcastLimiter,
  notificationController.adminBroadcastNotification
);
router.post(
  "/send",
  authenticateAdmin,
  requireSuperAdmin,
  broadcastLimiter,
  notificationController.adminSendDirectNotification
);
router.post(
  "/admin/check-receipts",
  authenticateAdmin,
  requireSuperAdmin,
  notificationController.adminTriggerReceiptCheck
);

export default router;
