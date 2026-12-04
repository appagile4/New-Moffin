import type { PushNotificationCategory, PushOwnerRole } from "@prisma/client";
import type { RequestHandler } from "express";
import { AppError } from "../middleware/errorHandler.js";
import * as broadcastService from "../services/broadcastNotification.service.js";
import * as pushService from "../services/pushNotification.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { uploadAssetToCloudinary } from "../utils/cloudinaryUpload.js";
import { requireAdminId } from "../utils/controllerHelpers.js";

const VALID_CATEGORIES = pushService.ALL_NOTIFICATION_CATEGORIES;

export const registerToken: RequestHandler = asyncHandler(async (req, res) => {
  const principal = req.pushPrincipal;
  if (!principal) {
    throw new AppError("Authentication required.", 401);
  }

  const device = await pushService.registerDeviceToken(principal, {
    expoPushToken: req.body?.expoPushToken,
    platform: req.body?.platform,
    deviceId: req.body?.deviceId,
    deviceName: req.body?.deviceName,
    appVersion: req.body?.appVersion,
  });

  res.status(200).json({
    success: true,
    message: "Push notification device token registered successfully.",
    data: { device },
  });
});

export const unregisterToken: RequestHandler = asyncHandler(async (req, res) => {
  const principal = req.pushPrincipal;
  if (!principal) {
    throw new AppError("Authentication required.", 401);
  }

  const expoPushToken =
    req.body?.expoPushToken ??
    req.query?.expoPushToken ??
    req.headers["x-expo-push-token"];

  const result = await pushService.unregisterDeviceToken(
    principal,
    expoPushToken
  );

  res.status(200).json({
    success: true,
    message: "Push device token deactivated for current account.",
    data: result,
  });
});

export const getNotifications: RequestHandler = asyncHandler(async (req, res) => {
  const principal = req.pushPrincipal;
  if (!principal) {
    throw new AppError("Authentication required.", 401);
  }

  const result = await pushService.listUserNotifications(principal, {
    page: req.query?.page,
    limit: req.query?.limit,
    category: req.query?.category,
    unreadOnly: req.query?.unreadOnly,
  });

  res.status(200).json({
    success: true,
    data: result,
  });
});

export const getUnreadCount: RequestHandler = asyncHandler(async (req, res) => {
  const principal = req.pushPrincipal;
  if (!principal) {
    throw new AppError("Authentication required.", 401);
  }

  const data = await pushService.getUnreadNotificationCount(principal);
  res.status(200).json({
    success: true,
    data,
  });
});

export const getNotificationById: RequestHandler = asyncHandler(
  async (req, res) => {
    const principal = req.pushPrincipal;
    if (!principal) {
      throw new AppError("Authentication required.", 401);
    }

    const id = String(req.params?.id ?? "").trim();
    const data = await pushService.getUserNotificationById(principal, id);

    res.status(200).json({
      success: true,
      data,
    });
  }
);

export const markOneRead: RequestHandler = asyncHandler(async (req, res) => {
  const principal = req.pushPrincipal;
  if (!principal) {
    throw new AppError("Authentication required.", 401);
  }

  const id = String(req.params?.id ?? "").trim();
  const data = await pushService.markNotificationRead(principal, id);

  res.status(200).json({
    success: true,
    data,
  });
});

export const markAllRead: RequestHandler = asyncHandler(async (req, res) => {
  const principal = req.pushPrincipal;
  if (!principal) {
    throw new AppError("Authentication required.", 401);
  }

  const data = await pushService.markAllNotificationsRead(principal);
  res.status(200).json({
    success: true,
    data,
  });
});

export const deleteNotification: RequestHandler = asyncHandler(
  async (req, res) => {
    const principal = req.pushPrincipal;
    if (!principal) {
      throw new AppError("Authentication required.", 401);
    }

    const id = String(req.params?.id ?? "").trim();
    const data = await pushService.deleteUserNotification(principal, id);

    res.status(200).json({
      success: true,
      message: "Notification deleted successfully.",
      data,
    });
  }
);

export const adminSendDirectNotification: RequestHandler = asyncHandler(
  async (req, res) => {
    requireAdminId(req);
    const title = String(req.body?.title ?? "").trim();
    const body = String(req.body?.body ?? req.body?.message ?? "").trim();
    if (!title || !body) {
      throw new AppError("title and body/message are required.", 400);
    }

    const rawCategory = String(req.body?.category ?? "announcement").trim();
    const category: PushNotificationCategory = VALID_CATEGORIES.has(
      rawCategory as PushNotificationCategory
    )
      ? (rawCategory as PushNotificationCategory)
      : "announcement";

    const screen =
      typeof req.body?.screen === "string" && req.body.screen.trim()
        ? req.body.screen.trim()
        : "/(vendor)/dashboard";
    const imageUrl =
      typeof req.body?.imageUrl === "string" && req.body.imageUrl.trim()
        ? req.body.imageUrl.trim()
        : null;
    const idempotencyKey =
      typeof req.body?.idempotencyKey === "string" &&
      req.body.idempotencyKey.trim()
        ? req.body.idempotencyKey.trim()
        : null;

    if (Array.isArray(req.body?.targets)) {
      const targets = (
        req.body.targets as Array<{ ownerRole?: string; userId?: string }>
      )
        .filter((t) => Boolean(t?.userId))
        .map((t) => ({
          ownerRole: (t.ownerRole === "client" || t.ownerRole === "admin"
            ? t.ownerRole
            : "vendor") as PushOwnerRole,
          userId: String(t.userId),
        }));
      const result = await pushService.sendNotificationToMultipleUsers(targets, {
        category,
        type: String(req.body?.type ?? "admin_direct"),
        title,
        body,
        screen,
        imageUrl,
        data:
          req.body?.data && typeof req.body.data === "object"
            ? (req.body.data as Record<string, unknown>)
            : {},
      });
      res.status(200).json({ success: true, data: result });
      return;
    }

    const rawRole = String(req.body?.ownerRole ?? "vendor")
      .trim()
      .toLowerCase();
    const ownerRole: PushOwnerRole =
      rawRole === "admin" || rawRole === "client" ? rawRole : "vendor";
    const targetUserId = String(req.body?.userId ?? "").trim();
    if (!targetUserId) {
      throw new AppError("userId or targets[] is required.", 400);
    }

    const result = await pushService.sendNotificationToUser({
      ownerRole,
      userId: targetUserId,
      category,
      type: String(req.body?.type ?? "admin_direct"),
      title,
      body,
      screen,
      imageUrl,
      idempotencyKey,
      data:
        req.body?.data && typeof req.body.data === "object"
          ? (req.body.data as Record<string, unknown>)
          : {},
    });

    res.status(200).json({ success: true, data: result });
  }
);

export const adminBroadcastNotification: RequestHandler = asyncHandler(
  async (req, res) => {
    const adminId = requireAdminId(req);
    const body = (req.body ?? {}) as Record<string, unknown>;

    // Normalize legacy `{ ownerRole, userId }` shape onto modern audienceType when omitted
    const explicitAudienceType = body.audienceType
      ? body.audienceType
      : body.userId
        ? String(body.ownerRole ?? "").toLowerCase() === "client"
          ? "SPECIFIC_CLIENT"
          : "SPECIFIC_VENDOR"
        : String(body.ownerRole ?? "").toLowerCase() === "client"
          ? "ALL_CLIENTS"
          : "ALL_VENDORS";

    const result = await broadcastService.createBroadcastNotification(
      {
        title: body.title,
        message: body.message ?? body.body,
        imageUrl: body.imageUrl,
        broadcastType: body.broadcastType ?? body.type,
        category: body.category,
        audienceType: explicitAudienceType,
        targetUserIds:
          body.targetUserIds ?? (body.userId ? [body.userId] : undefined),
        targetVendorIds: body.targetVendorIds,
        targetClientIds: body.targetClientIds,
        targets: body.targets,
        targetRoles: body.targetRoles,
        audienceFilters:
          (body.audienceFilters as broadcastService.AudienceFiltersInput) ?? {},
        priority: body.priority,
        deepLinkScreen: body.deepLinkScreen ?? body.screen,
        scheduledAt: body.scheduledAt,
        sendNow: body.sendNow,
        idempotencyKey: body.idempotencyKey,
        processSynchronously: Boolean(body.processSynchronously),
      },
      adminId,
      req.ip ?? null
    );

    res.status(result.broadcast.status === "SCHEDULED" ? 201 : 202).json({
      success: true,
      message: result.message,
      data: result,
    });
  }
);

export const adminGetBroadcasts: RequestHandler = asyncHandler(
  async (req, res) => {
    const result = await broadcastService.getBroadcastHistory(req.query);
    res.status(200).json({
      success: true,
      data: result,
    });
  }
);

export const adminGetBroadcastById: RequestHandler = asyncHandler(
  async (req, res) => {
    const data = await broadcastService.getBroadcastDetail(
      String(req.params.id ?? "")
    );
    res.status(200).json({
      success: true,
      data,
    });
  }
);

export const adminCancelBroadcast: RequestHandler = asyncHandler(
  async (req, res) => {
    const adminId = requireAdminId(req);
    const data = await broadcastService.cancelScheduledBroadcast(
      String(req.params.id ?? ""),
      adminId,
      req.ip ?? null
    );
    res.status(200).json({
      success: true,
      message: "Scheduled broadcast notification cancelled.",
      data,
    });
  }
);

export const adminRetryBroadcast: RequestHandler = asyncHandler(
  async (req, res) => {
    const adminId = requireAdminId(req);
    const data = await broadcastService.retryFailedBroadcastDeliveries(
      String(req.params.id ?? ""),
      adminId,
      req.ip ?? null
    );
    res.status(200).json({
      success: true,
      message: `Retried ${data.retriedCount} failed deliveries (${data.succeededCount} succeeded).`,
      data,
    });
  }
);

export const adminGetBroadcastRecipients: RequestHandler = asyncHandler(
  async (req, res) => {
    const data = await broadcastService.listBroadcastRecipients(req.query);
    res.status(200).json({
      success: true,
      data,
    });
  }
);

export const adminUploadNotificationImage: RequestHandler = asyncHandler(
  async (req, res) => {
    requireAdminId(req);
    if (!req.file?.buffer) {
      throw new AppError("Please upload a valid PNG/JPEG/WEBP image (max 5MB).", 400);
    }
    const uploaded = await uploadAssetToCloudinary(
      req.file.buffer,
      "moffin_admin/broadcast_images",
      req.file.mimetype
    );
    res.status(201).json({
      success: true,
      message: "Broadcast notification image uploaded successfully.",
      data: {
        imageUrl: uploaded.secure_url,
        publicId: uploaded.public_id,
      },
    });
  }
);

export const adminTriggerReceiptCheck: RequestHandler = asyncHandler(
  async (req, res) => {
    const ticketIds = Array.isArray(req.body?.ticketIds)
      ? req.body.ticketIds.map((v: unknown) => String(v))
      : undefined;

    const result = await pushService.checkPushReceipts(ticketIds);
    res.status(200).json({
      success: true,
      data: result,
    });
  }
);
