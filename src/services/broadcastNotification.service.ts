import type {
  BroadcastAudienceType,
  BroadcastStatus,
  BroadcastType,
  Prisma,
  PushNotificationCategory,
  PushOwnerRole,
} from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidUuid } from "../middleware/vendorAdminMiddleware.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";
import { logAction } from "./audit.service.js";
import {
  ALL_NOTIFICATION_CATEGORIES,
  defaultChannelForCategory,
  deleteUserNotification,
  getUnreadNotificationCount,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  sendNotificationToMultipleUsers,
  sendNotificationToUser,
  sendPushNotifications,
  syncBroadcastDeliveryAndReadStats,
  type ExpoPushMessage,
  type PushNotificationPriority,
} from "./pushNotification.service.js";

const BROADCAST_BATCH_SIZE = 100;
const SCHEDULED_POLL_INTERVAL_MS = 15_000;
const MAX_DELIVERY_RETRIES = 3;

let broadcastScheduler: ReturnType<typeof setInterval> | null = null;

export interface AudienceFiltersInput {
  targetRole?: "all" | "vendor" | "client";
  verificationStatus?: "pending" | "approved" | "rejected";
  isActive?: boolean;
  tierName?: string;
  isWithdrawalEligible?: boolean;
  countryIso?: string;
  clientStatus?: "active" | "inactive" | "blocked";
  businessType?: string;
}

export interface BroadcastTargetRef {
  ownerRole: Extract<PushOwnerRole, "vendor" | "client">;
  userId: string;
}

export interface CreateBroadcastInput {
  title: unknown;
  message?: unknown;
  body?: unknown;
  imageUrl?: unknown;
  broadcastType?: unknown;
  category?: unknown;
  audienceType?: unknown;
  targetUserIds?: unknown;
  targetVendorIds?: unknown;
  targetClientIds?: unknown;
  targets?: unknown;
  targetRoles?: unknown;
  audienceFilters?: AudienceFiltersInput;
  priority?: unknown;
  deepLinkScreen?: unknown;
  screen?: unknown;
  scheduledAt?: unknown;
  sendNow?: unknown;
  idempotencyKey?: unknown;
  processSynchronously?: boolean;
}

const VALID_BROADCAST_TYPES = new Set<BroadcastType>([
  "GENERAL_ANNOUNCEMENT",
  "MAINTENANCE_ALERT",
  "IMPORTANT_UPDATE",
  "PROMOTIONAL_NOTIFICATION",
  "WALLET_INFORMATION",
  "ACCOUNT_UPDATE",
  "SYSTEM_NOTIFICATION",
]);

const VALID_AUDIENCE_TYPES = new Set<BroadcastAudienceType>([
  "ALL_USERS",
  "ALL_VENDORS",
  "ALL_CLIENTS",
  "SPECIFIC_VENDOR",
  "SPECIFIC_CLIENT",
  "MULTIPLE_USERS",
  "FILTERED_USERS",
]);

const categoryForBroadcastType = (
  type: BroadcastType,
  explicit?: unknown
): PushNotificationCategory => {
  if (
    typeof explicit === "string" &&
    ALL_NOTIFICATION_CATEGORIES.has(explicit as PushNotificationCategory)
  ) {
    return explicit as PushNotificationCategory;
  }
  switch (type) {
    case "MAINTENANCE_ALERT":
      return "maintenance";
    case "PROMOTIONAL_NOTIFICATION":
      return "promotion";
    case "WALLET_INFORMATION":
      return "wallet";
    case "ACCOUNT_UPDATE":
      return "account";
    case "IMPORTANT_UPDATE":
    case "SYSTEM_NOTIFICATION":
      return "system";
    case "GENERAL_ANNOUNCEMENT":
    default:
      return "announcement";
  }
};

const defaultScreenForType = (type: BroadcastType): string => {
  switch (type) {
    case "WALLET_INFORMATION":
      return "/(vendor)/dashboard";
    case "ACCOUNT_UPDATE":
      return "/(vendor)/profile";
    default:
      return "/(vendor)/dashboard";
  }
};

const sanitizeText = (raw: unknown, maxLen: number): string =>
  String(raw ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLen);

const normalizeBroadcastType = (raw: unknown): BroadcastType => {
  const upper = String(raw ?? "GENERAL_ANNOUNCEMENT")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (VALID_BROADCAST_TYPES.has(upper as BroadcastType)) {
    return upper as BroadcastType;
  }
  return "GENERAL_ANNOUNCEMENT";
};

const normalizeAudienceType = (raw: unknown): BroadcastAudienceType => {
  const upper = String(raw ?? "ALL_VENDORS")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (VALID_AUDIENCE_TYPES.has(upper as BroadcastAudienceType)) {
    return upper as BroadcastAudienceType;
  }
  throw new AppError(
    `Invalid audienceType. Must be one of: ${[...VALID_AUDIENCE_TYPES].join(", ")}`,
    400
  );
};

const normalizePriority = (raw: unknown): PushNotificationPriority => {
  const val = String(raw ?? "high").trim().toLowerCase();
  if (val === "default" || val === "normal" || val === "high") return val;
  return "high";
};

const parseUuidArray = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const v of raw) {
    const id = typeof v === "string" ? v.trim() : "";
    if (id && isValidUuid(id)) seen.add(id);
  }
  return [...seen];
};

const parseTargetsList = (input: CreateBroadcastInput): {
  vendorIds: string[];
  clientIds: string[];
  normalizedRefs: BroadcastTargetRef[];
} => {
  const vendorIds = new Set<string>(parseUuidArray(input.targetVendorIds));
  const clientIds = new Set<string>(parseUuidArray(input.targetClientIds));
  const genericIds = parseUuidArray(input.targetUserIds);

  if (Array.isArray(input.targets)) {
    for (const entry of input.targets) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as { ownerRole?: unknown; role?: unknown; userId?: unknown; id?: unknown };
      const role = String(e.ownerRole ?? e.role ?? "vendor").trim().toLowerCase();
      const userId = String(e.userId ?? e.id ?? "").trim();
      if (!isValidUuid(userId)) continue;
      if (role === "client") clientIds.add(userId);
      else vendorIds.add(userId);
    }
  }

  const normalizedRefs: BroadcastTargetRef[] = [
    ...[...vendorIds].map((userId) => ({ ownerRole: "vendor" as const, userId })),
    ...[...clientIds].map((userId) => ({ ownerRole: "client" as const, userId })),
  ];

  // Fallback for plain string[] targetUserIds
  for (const id of genericIds) {
    if (!vendorIds.has(id) && !clientIds.has(id)) {
      vendorIds.add(id);
      normalizedRefs.push({ ownerRole: "vendor", userId: id });
    }
  }

  return {
    vendorIds: [...vendorIds],
    clientIds: [...clientIds],
    normalizedRefs,
  };
};

export const resolveBroadcastRecipients = async ({
  audienceType,
  targetUserIds = [],
  targetRoles = [],
  audienceFilters = {},
}: {
  audienceType: BroadcastAudienceType;
  targetUserIds?: unknown;
  targetRoles?: unknown;
  audienceFilters?: AudienceFiltersInput;
}): Promise<BroadcastTargetRef[]> => {
  const filters = audienceFilters ?? {};
  const explicit = Array.isArray(targetUserIds) ? targetUserIds : [];
  const results = new Map<string, BroadcastTargetRef>();

  const addVendorIds = (ids: string[]) => {
    for (const id of ids) {
      results.set(`vendor:${id}`, { ownerRole: "vendor", userId: id });
    }
  };
  const addClientIds = (ids: string[]) => {
    for (const id of ids) {
      results.set(`client:${id}`, { ownerRole: "client", userId: id });
    }
  };

  if (audienceType === "SPECIFIC_VENDOR") {
    const ids = explicit
      .map((item) =>
        typeof item === "string"
          ? item
          : item && typeof item === "object"
            ? String((item as { userId?: unknown }).userId ?? "")
            : ""
      )
      .filter((id) => isValidUuid(id));
    if (ids.length === 0) {
      throw new AppError("Select at least one valid vendor recipient.", 400);
    }
    const found = await prisma.vendor.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    });
    addVendorIds(found.map((v) => v.id));
    return [...results.values()];
  }

  if (audienceType === "SPECIFIC_CLIENT") {
    const ids = explicit
      .map((item) =>
        typeof item === "string"
          ? item
          : item && typeof item === "object"
            ? String((item as { userId?: unknown }).userId ?? "")
            : ""
      )
      .filter((id) => isValidUuid(id));
    if (ids.length === 0) {
      throw new AppError("Select at least one valid client recipient.", 400);
    }
    const found = await prisma.clientAccount.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    });
    addClientIds(found.map((c) => c.id));
    return [...results.values()];
  }

  if (audienceType === "MULTIPLE_USERS") {
    const rawRefs = explicit
      .map((item) => {
        if (typeof item === "string" && isValidUuid(item)) {
          return { ownerRole: "vendor" as const, userId: item };
        }
        if (item && typeof item === "object") {
          const obj = item as { ownerRole?: unknown; userId?: unknown };
          const id = String(obj.userId ?? "").trim();
          const role = String(obj.ownerRole ?? "vendor").trim().toLowerCase();
          if (isValidUuid(id)) {
            return {
              ownerRole: role === "client" ? ("client" as const) : ("vendor" as const),
              userId: id,
            };
          }
        }
        return null;
      })
      .filter((v): v is BroadcastTargetRef => Boolean(v));

    const vIds = rawRefs.filter((r) => r.ownerRole === "vendor").map((r) => r.userId);
    const cIds = rawRefs.filter((r) => r.ownerRole === "client").map((r) => r.userId);
    const plainIds = rawRefs.map((r) => r.userId);

    const [foundVendors, foundClients] = await Promise.all([
      plainIds.length > 0
        ? prisma.vendor.findMany({
            where: { id: { in: vIds.length > 0 ? [...new Set([...vIds, ...plainIds])] : plainIds } },
            select: { id: true },
          })
        : [],
      plainIds.length > 0
        ? prisma.clientAccount.findMany({
            where: { id: { in: cIds.length > 0 ? [...new Set([...cIds, ...plainIds])] : plainIds } },
            select: { id: true },
          })
        : [],
    ]);
    addVendorIds(foundVendors.map((v) => v.id));
    addClientIds(foundClients.map((c) => c.id));
    return [...results.values()];
  }

  const rolesSet = new Set<string>(
    Array.isArray(targetRoles)
      ? targetRoles.map((r) => String(r).toLowerCase())
      : []
  );

  const includeVendors =
    audienceType === "ALL_USERS" ||
    audienceType === "ALL_VENDORS" ||
    (audienceType === "FILTERED_USERS" &&
      (filters.targetRole === "vendor" ||
        filters.targetRole === "all" ||
        (!filters.targetRole && !rolesSet.has("client")) ||
        rolesSet.has("vendor")));

  const includeClients =
    audienceType === "ALL_USERS" ||
    audienceType === "ALL_CLIENTS" ||
    (audienceType === "FILTERED_USERS" &&
      (filters.targetRole === "client" ||
        filters.targetRole === "all" ||
        rolesSet.has("client")));

  if (includeVendors) {
    const vendorWhere: Prisma.VendorWhereInput = {};
    if (audienceType !== "FILTERED_USERS" || filters.isActive === undefined) {
      vendorWhere.isActive = true;
    } else {
      vendorWhere.isActive = Boolean(filters.isActive);
    }
    if (filters.verificationStatus) {
      vendorWhere.verificationStatus = filters.verificationStatus;
    }
    if (filters.tierName?.trim()) {
      vendorWhere.currentTierDisplayName = filters.tierName.trim();
    }
    if (filters.isWithdrawalEligible !== undefined) {
      vendorWhere.isWithdrawalEligible = Boolean(filters.isWithdrawalEligible);
    }
    if (filters.countryIso?.trim()) {
      vendorWhere.countryIso = filters.countryIso.trim().toUpperCase();
    }

    const vendors = await prisma.vendor.findMany({
      where: vendorWhere,
      select: { id: true },
    });
    addVendorIds(vendors.map((v) => v.id));
  }

  if (includeClients) {
    const clientWhere: Prisma.ClientAccountWhereInput = {};
    if (filters.clientStatus) {
      clientWhere.status = filters.clientStatus;
    } else if (audienceType !== "FILTERED_USERS") {
      clientWhere.isActive = true;
      clientWhere.isBlocked = false;
    }
    if (filters.isActive !== undefined) {
      clientWhere.isActive = Boolean(filters.isActive);
    }
    if (filters.businessType?.trim()) {
      clientWhere.businessType = {
        contains: filters.businessType.trim(),
        mode: "insensitive",
      };
    }

    const clients = await prisma.clientAccount.findMany({
      where: clientWhere,
      select: { id: true },
    });
    addClientIds(clients.map((c) => c.id));
  }

  return [...results.values()];
};

export const processBroadcastJob = async (
  broadcastId: string
): Promise<{
  broadcastId: string;
  status: BroadcastStatus;
  totalRecipients: number;
  successfulDeliveries: number;
  failedDeliveries: number;
}> => {
  const claim = await prisma.broadcastNotification.updateMany({
    where: {
      id: broadcastId,
      status: { in: ["SCHEDULED", "PROCESSING"] },
    },
    data: {
      status: "PROCESSING",
      sentAt: new Date(),
    },
  });

  const broadcast = await prisma.broadcastNotification.findUnique({
    where: { id: broadcastId },
  });
  if (!broadcast) {
    throw new AppError("Broadcast notification not found", 404);
  }
  if (claim.count === 0 && broadcast.status !== "PROCESSING") {
    return {
      broadcastId: broadcast.id,
      status: broadcast.status,
      totalRecipients: broadcast.totalRecipients,
      successfulDeliveries: broadcast.successfulDeliveries,
      failedDeliveries: broadcast.failedDeliveries,
    };
  }

  try {
    const recipients = await resolveBroadcastRecipients({
      audienceType: broadcast.audienceType,
      targetUserIds: broadcast.targetUserIds,
      targetRoles: broadcast.targetRoles,
      audienceFilters:
        (broadcast.audienceFilters as AudienceFiltersInput | null) ?? {},
    });

    await prisma.broadcastNotification.update({
      where: { id: broadcast.id },
      data: { totalRecipients: recipients.length },
    });

    const channelId = defaultChannelForCategory(broadcast.category);
    const priority = (broadcast.priority as PushNotificationPriority) || "high";
    const screen = broadcast.deepLinkScreen || "/(vendor)/dashboard";
    let processedRecipients = 0;

    for (let i = 0; i < recipients.length; i += BROADCAST_BATCH_SIZE) {
      const batch = recipients.slice(i, i + BROADCAST_BATCH_SIZE);
      const batchVendorIds = batch
        .filter((r) => r.ownerRole === "vendor")
        .map((r) => r.userId);
      const batchClientIds = batch
        .filter((r) => r.ownerRole === "client")
        .map((r) => r.userId);

      // 1. Create idempotent UserNotification records for batch
      const notificationsToCreate: Prisma.UserNotificationCreateManyInput[] =
        batch.map((r) => ({
          ownerRole: r.ownerRole,
          vendorId: r.ownerRole === "vendor" ? r.userId : null,
          clientId: r.ownerRole === "client" ? r.userId : null,
          category: broadcast.category,
          type: `broadcast_${broadcast.broadcastType.toLowerCase()}`,
          title: broadcast.title,
          body: broadcast.message,
          priority,
          imageUrl: broadcast.imageUrl,
          screen,
          broadcastId: broadcast.id,
          idempotencyKey: `broadcast:${broadcast.id}:${r.ownerRole}:${r.userId}`,
          data: {
            category: broadcast.category,
            type: `broadcast_${broadcast.broadcastType.toLowerCase()}`,
            broadcastType: broadcast.broadcastType,
            broadcastId: broadcast.id,
            imageUrl: broadcast.imageUrl,
            screen,
            priority,
          } as Prisma.InputJsonValue,
        }));

      await prisma.userNotification.createMany({
        data: notificationsToCreate,
        skipDuplicates: true,
      });

      // Query back the created UserNotifications for this batch
      const idempKeys = notificationsToCreate.map((n) => String(n.idempotencyKey));
      const createdNotifications = await prisma.userNotification.findMany({
        where: { idempotencyKey: { in: idempKeys } },
      });
      const notifByOwner = new Map(
        createdNotifications.map((n) => [
          `${n.ownerRole}:${n.vendorId || n.clientId || n.adminId}`,
          n,
        ])
      );

      // 2. Emit Socket.IO events for real-time foreground refresh
      for (const n of createdNotifications) {
        const targetId = n.vendorId || n.clientId || n.adminId;
        if (!targetId) continue;
        emitRealtimeEvent({
          event: "notification:new",
          includeAdmins: false,
          ...(n.ownerRole === "vendor" ? { vendorId: targetId } : {}),
          ...(n.ownerRole === "client" ? { clientId: targetId } : {}),
          payload: {
            notification: {
              id: n.id,
              category: n.category,
              type: n.type,
              title: n.title,
              body: n.body,
              priority: n.priority,
              imageUrl: n.imageUrl,
              broadcastId: n.broadcastId,
              screen: n.screen,
              data: n.data,
              isRead: n.isRead,
              createdAt: n.createdAt,
            },
          },
        });
      }

      // 3. Gather all active multi-device tokens for this batch
      const tokens = await prisma.pushDeviceToken.findMany({
        where: {
          isActive: true,
          OR: [
            ...(batchVendorIds.length > 0
              ? [{ ownerRole: "vendor" as const, vendorId: { in: batchVendorIds } }]
              : []),
            ...(batchClientIds.length > 0
              ? [{ ownerRole: "client" as const, clientId: { in: batchClientIds } }]
              : []),
          ],
        },
        select: {
          id: true,
          ownerRole: true,
          vendorId: true,
          clientId: true,
          expoPushToken: true,
        },
      });

      const tokensByOwner = new Map<
        string,
        Array<{ id: string; expoPushToken: string }>
      >();
      for (const t of tokens) {
        const uid = t.vendorId || t.clientId;
        if (!uid) continue;
        const key = `${t.ownerRole}:${uid}`;
        const list = tokensByOwner.get(key) ?? [];
        list.push({ id: t.id, expoPushToken: t.expoPushToken });
        tokensByOwner.set(key, list);
      }

      const pushMessages: ExpoPushMessage[] = [];
      const noTokenLogs: Prisma.NotificationDeliveryLogCreateManyInput[] = [];

      for (const r of batch) {
        const ownerKey = `${r.ownerRole}:${r.userId}`;
        const notif = notifByOwner.get(ownerKey);
        const userTokens = tokensByOwner.get(ownerKey) ?? [];

        if (userTokens.length === 0) {
          noTokenLogs.push({
            notificationId: notif?.id ?? null,
            broadcastId: broadcast.id,
            ownerRole: r.ownerRole,
            userId: r.userId,
            provider: "expo",
            status: "no_token",
            errorMessage: "No active registered push token for user",
          });
          continue;
        }

        for (const dt of userTokens) {
          pushMessages.push({
            to: dt.expoPushToken,
            title: broadcast.title,
            body: broadcast.message,
            sound: "default",
            priority,
            channelId,
            ...(broadcast.imageUrl
              ? { mutableContent: true, richContent: { image: broadcast.imageUrl } }
              : {}),
            data: {
              notificationId: notif?.id,
              broadcastId: broadcast.id,
              broadcastType: broadcast.broadcastType,
              category: broadcast.category,
              screen,
              imageUrl: broadcast.imageUrl,
            },
            _notificationId: notif?.id ?? null,
            _broadcastId: broadcast.id,
            _deviceTokenId: dt.id,
            _ownerRole: r.ownerRole,
            _userId: r.userId,
          });
        }
      }

      if (noTokenLogs.length > 0) {
        await prisma.notificationDeliveryLog.createMany({ data: noTokenLogs });
      }

      if (pushMessages.length > 0) {
        const pushRes = await sendPushNotifications(pushMessages);
        const okNotifIds = new Set(
          pushRes.deliveryResults
            .filter((res) => res.status === "sent_ticket" && res.notificationId)
            .map((res) => String(res.notificationId))
        );
        if (okNotifIds.size > 0) {
          await prisma.userNotification.updateMany({
            where: { id: { in: [...okNotifIds] } },
            data: { pushSent: true },
          });
        }
      }

      processedRecipients += batch.length;
      await prisma.broadcastNotification.update({
        where: { id: broadcast.id },
        data: { processedRecipients },
      });
    }

    await syncBroadcastDeliveryAndReadStats(broadcast.id);
    const refreshed = await prisma.broadcastNotification.findUniqueOrThrow({
      where: { id: broadcast.id },
    });

    const finalStatus: BroadcastStatus =
      refreshed.failedDeliveries > 0
        ? refreshed.successfulDeliveries > 0
          ? "PARTIALLY_FAILED"
          : "FAILED"
        : "SENT";

    const completed = await prisma.broadcastNotification.update({
      where: { id: broadcast.id },
      data: {
        status: finalStatus,
        completedAt: new Date(),
      },
    });

    emitRealtimeEvent({
      event: "broadcast:updated",
      includeAdmins: true,
      payload: {
        broadcastId: completed.id,
        status: completed.status,
        totalRecipients: completed.totalRecipients,
        successfulDeliveries: completed.successfulDeliveries,
        failedDeliveries: completed.failedDeliveries,
      },
    });

    return {
      broadcastId: completed.id,
      status: completed.status,
      totalRecipients: completed.totalRecipients,
      successfulDeliveries: completed.successfulDeliveries,
      failedDeliveries: completed.failedDeliveries,
    };
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message.slice(0, 240) : "Broadcast dispatch failed";
    await prisma.broadcastNotification
      .update({
        where: { id: broadcast.id },
        data: {
          status: "FAILED",
          lastError: errMsg,
          completedAt: new Date(),
        },
      })
      .catch(() => undefined);

    return {
      broadcastId: broadcast.id,
      status: "FAILED",
      totalRecipients: broadcast.totalRecipients,
      successfulDeliveries: broadcast.successfulDeliveries,
      failedDeliveries: broadcast.failedDeliveries,
    };
  }
};

export const createBroadcastNotification = async (
  input: CreateBroadcastInput,
  adminId: string,
  ipAddress: string | null = null
) => {
  const title = sanitizeText(input.title, 140);
  const message = sanitizeText(input.message ?? input.body, 2000);
  if (title.length < 3 || message.length < 3) {
    throw new AppError(
      "Notification title (min 3 chars) and message (min 3 chars) are required.",
      400
    );
  }

  const imageUrl =
    typeof input.imageUrl === "string" && input.imageUrl.trim()
      ? input.imageUrl.trim().slice(0, 500)
      : null;

  const broadcastType = normalizeBroadcastType(input.broadcastType);
  const category = categoryForBroadcastType(broadcastType, input.category);
  const audienceType = normalizeAudienceType(input.audienceType);
  const priority = normalizePriority(input.priority);
  const deepLinkScreen =
    typeof (input.deepLinkScreen ?? input.screen) === "string" &&
    String(input.deepLinkScreen ?? input.screen).trim()
      ? String(input.deepLinkScreen ?? input.screen).trim().slice(0, 120)
      : defaultScreenForType(broadcastType);

  const idempotencyKey =
    typeof input.idempotencyKey === "string" && input.idempotencyKey.trim()
      ? input.idempotencyKey.trim().slice(0, 120)
      : null;

  if (idempotencyKey) {
    const existing = await prisma.broadcastNotification.findUnique({
      where: { idempotencyKey },
    });
    if (existing) {
      return {
        broadcast: existing,
        deduplicated: true,
        message: "Duplicate broadcast request prevented cleanly.",
      };
    }
  }

  let scheduledAt: Date | null = null;
  const wantsSchedule =
    input.sendNow === false ||
    (input.sendNow !== true && Boolean(input.scheduledAt));

  if (wantsSchedule && input.scheduledAt) {
    const parsedDate = new Date(String(input.scheduledAt));
    if (Number.isNaN(parsedDate.getTime())) {
      throw new AppError("Invalid scheduledAt timestamp.", 400);
    }
    scheduledAt = parsedDate;
  }

  const parsedTargets = parseTargetsList(input);
  const targetUserIdsForAudience =
    audienceType === "SPECIFIC_VENDOR"
      ? parsedTargets.vendorIds
      : audienceType === "SPECIFIC_CLIENT"
        ? parsedTargets.clientIds
        : parsedTargets.normalizedRefs;

  const resolvedRecipients = await resolveBroadcastRecipients({
    audienceType,
    targetUserIds: targetUserIdsForAudience,
    targetRoles: input.targetRoles,
    audienceFilters: input.audienceFilters ?? {},
  });

  if (resolvedRecipients.length === 0) {
    throw new AppError(
      "No matching active users found for the selected target audience.",
      400
    );
  }

  const targetRoles = Array.from(
    new Set(resolvedRecipients.map((r) => r.ownerRole))
  );
  const isFutureSchedule =
    Boolean(scheduledAt && scheduledAt.getTime() > Date.now() + 2_000);

  const created = await prisma.broadcastNotification.create({
    data: {
      title,
      message,
      imageUrl,
      broadcastType,
      category,
      audienceType,
      targetUserIds: targetUserIdsForAudience as unknown as Prisma.InputJsonValue,
      targetRoles: targetRoles as unknown as Prisma.InputJsonValue,
      audienceFilters: (input.audienceFilters ?? {}) as Prisma.InputJsonValue,
      priority,
      deepLinkScreen,
      status: isFutureSchedule ? "SCHEDULED" : "PROCESSING",
      idempotencyKey,
      scheduledAt: scheduledAt ?? null,
      totalRecipients: resolvedRecipients.length,
      createdBy: adminId,
    },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: isFutureSchedule
      ? "ADMIN_BROADCAST_SCHEDULED"
      : "ADMIN_BROADCAST_CREATED",
    targetType: "BroadcastNotification",
    targetId: created.id,
    metadata: {
      title: created.title,
      broadcastType: created.broadcastType,
      audienceType: created.audienceType,
      totalRecipients: created.totalRecipients,
      scheduledAt: created.scheduledAt,
    },
    ipAddress,
  });

  if (!isFutureSchedule) {
    if (input.processSynchronously) {
      const dispatchSummary = await processBroadcastJob(created.id);
      const updatedBroadcast = await prisma.broadcastNotification.findUniqueOrThrow({
        where: { id: created.id },
      });
      return {
        broadcast: updatedBroadcast,
        dispatchSummary,
        deduplicated: false,
        message: "Broadcast dispatched cleanly.",
      };
    }

    setImmediate(() => {
      void processBroadcastJob(created.id).catch((err) => {
        console.error("[Broadcast] Background dispatch failed:", err);
      });
    });
  }

  return {
    broadcast: created,
    deduplicated: false,
    message: isFutureSchedule
      ? "Broadcast scheduled successfully."
      : "Broadcast queued for batch delivery.",
  };
};

export const processDueScheduledBroadcasts = async (): Promise<number> => {
  const due = await prisma.broadcastNotification.findMany({
    where: {
      status: "SCHEDULED",
      scheduledAt: { lte: new Date() },
    },
    orderBy: { scheduledAt: "asc" },
    take: 25,
    select: { id: true },
  });

  let processed = 0;
  for (const row of due) {
    await processBroadcastJob(row.id);
    processed += 1;
  }
  return processed;
};

export const cancelScheduledBroadcast = async (
  broadcastId: string,
  adminId: string,
  ipAddress: string | null = null
) => {
  if (!isValidUuid(broadcastId)) {
    throw new AppError("Invalid broadcast ID", 400);
  }
  const existing = await prisma.broadcastNotification.findUnique({
    where: { id: broadcastId },
  });
  if (!existing) {
    throw new AppError("Broadcast notification not found", 404);
  }
  if (existing.status !== "SCHEDULED") {
    throw new AppError(
      `Only SCHEDULED notifications can be cancelled (current status: ${existing.status})`,
      400
    );
  }

  const res = await prisma.broadcastNotification.updateMany({
    where: { id: broadcastId, status: "SCHEDULED" },
    data: { status: "CANCELLED", cancelledAt: new Date() },
  });
  if (res.count !== 1) {
    throw new AppError("Broadcast could not be cancelled (already processed)", 409);
  }

  const updated = await prisma.broadcastNotification.findUniqueOrThrow({
    where: { id: broadcastId },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "ADMIN_BROADCAST_CANCELLED",
    targetType: "BroadcastNotification",
    targetId: updated.id,
    metadata: { title: updated.title },
    ipAddress,
  });

  emitRealtimeEvent({
    event: "broadcast:updated",
    includeAdmins: true,
    payload: {
      broadcastId: updated.id,
      status: updated.status,
    },
  });

  return { broadcast: updated };
};

export const retryFailedBroadcastDeliveries = async (
  broadcastId: string,
  adminId: string,
  ipAddress: string | null = null
) => {
  if (!isValidUuid(broadcastId)) {
    throw new AppError("Invalid broadcast ID", 400);
  }
  const broadcast = await prisma.broadcastNotification.findUnique({
    where: { id: broadcastId },
  });
  if (!broadcast) {
    throw new AppError("Broadcast notification not found", 404);
  }

  const failedLogs = await prisma.notificationDeliveryLog.findMany({
    where: {
      broadcastId,
      status: "failed",
      retryCount: { lt: MAX_DELIVERY_RETRIES },
      expoPushToken: { not: null },
    },
    include: {
      deviceToken: { select: { id: true, isActive: true } },
    },
    take: 500,
  });

  const retryable = failedLogs.filter(
    (l) => l.expoPushToken && (l.deviceToken ? l.deviceToken.isActive : true)
  );
  if (retryable.length === 0) {
    return {
      broadcast,
      retriedCount: 0,
      succeededCount: 0,
      stillFailedCount: 0,
    };
  }

  const messages: ExpoPushMessage[] = retryable.map((log) => ({
    to: String(log.expoPushToken),
    title: broadcast.title,
    body: broadcast.message,
    sound: "default",
    priority: (broadcast.priority as PushNotificationPriority) || "high",
    channelId: defaultChannelForCategory(broadcast.category),
    ...(broadcast.imageUrl
      ? { mutableContent: true, richContent: { image: broadcast.imageUrl } }
      : {}),
    data: {
      notificationId: log.notificationId,
      broadcastId: broadcast.id,
      screen: broadcast.deepLinkScreen || "/(vendor)/dashboard",
      imageUrl: broadcast.imageUrl,
    },
    _notificationId: log.notificationId,
    _broadcastId: broadcast.id,
    _deviceTokenId: log.deviceTokenId,
    _ownerRole: log.ownerRole,
    _userId: log.userId,
  }));

  const pushRes = await sendPushNotifications(messages, { skipDeliveryLog: true });
  const now = new Date();
  let succeededCount = 0;
  let stillFailedCount = 0;

  for (let idx = 0; idx < retryable.length; idx += 1) {
    const log = retryable[idx];
    const outcome = pushRes.deliveryResults[idx];
    if (!log || !outcome) continue;

    if (outcome.status === "sent_ticket") {
      succeededCount += 1;
      await prisma.notificationDeliveryLog.update({
        where: { id: log.id },
        data: {
          status: "sent_ticket",
          ticketId: outcome.ticketId,
          errorCode: null,
          errorMessage: null,
          providerResponse: outcome.providerResponse as Prisma.InputJsonValue,
          retryCount: { increment: 1 },
          lastAttemptAt: now,
        },
      });
      if (log.notificationId) {
        await prisma.userNotification
          .update({
            where: { id: log.notificationId },
            data: { pushSent: true },
          })
          .catch(() => undefined);
      }
    } else {
      stillFailedCount += 1;
      await prisma.notificationDeliveryLog.update({
        where: { id: log.id },
        data: {
          status: "failed",
          errorCode: outcome.errorCode,
          errorMessage: outcome.errorMessage,
          providerResponse: outcome.providerResponse as Prisma.InputJsonValue,
          retryCount: { increment: 1 },
          lastAttemptAt: now,
        },
      });
    }
  }

  await syncBroadcastDeliveryAndReadStats(broadcast.id);
  const refreshed = await prisma.broadcastNotification.findUniqueOrThrow({
    where: { id: broadcast.id },
  });

  const nextStatus: BroadcastStatus =
    refreshed.failedDeliveries > 0
      ? refreshed.successfulDeliveries > 0
        ? "PARTIALLY_FAILED"
        : "FAILED"
      : "SENT";

  const finalBroadcast = await prisma.broadcastNotification.update({
    where: { id: broadcast.id },
    data: { status: nextStatus },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "ADMIN_BROADCAST_RETRY_DELIVERY",
    targetType: "BroadcastNotification",
    targetId: broadcast.id,
    metadata: {
      retriedCount: retryable.length,
      succeededCount,
      stillFailedCount,
    },
    ipAddress,
  });

  return {
    broadcast: finalBroadcast,
    retriedCount: retryable.length,
    succeededCount,
    stillFailedCount,
  };
};

export const getBroadcastHistory = async (
  query: {
    page?: unknown;
    limit?: unknown;
    status?: unknown;
    search?: unknown;
    type?: unknown;
  } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    15,
    100
  );
  const where: Prisma.BroadcastNotificationWhereInput = {};
  if (typeof query.status === "string" && query.status !== "all") {
    where.status = query.status as BroadcastStatus;
  }
  if (
    typeof query.type === "string" &&
    query.type !== "all" &&
    VALID_BROADCAST_TYPES.has(query.type as BroadcastType)
  ) {
    where.broadcastType = query.type as BroadcastType;
  }
  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search) {
    where.OR = [
      { title: { contains: search, mode: "insensitive" } },
      { message: { contains: search, mode: "insensitive" } },
    ];
  }

  const [broadcasts, total, aggregates] = await Promise.all([
    prisma.broadcastNotification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        createdByAdmin: {
          select: { id: true, name: true, email: true },
        },
      },
    }),
    prisma.broadcastNotification.count({ where }),
    prisma.broadcastNotification.aggregate({
      _count: { _all: true },
      _sum: {
        totalRecipients: true,
        successfulDeliveries: true,
        failedDeliveries: true,
        readCount: true,
      },
    }),
  ]);

  const scheduledCount = await prisma.broadcastNotification.count({
    where: { status: "SCHEDULED" },
  });

  return {
    broadcasts,
    stats: {
      totalBroadcasts: aggregates._count._all,
      scheduledCount,
      totalRecipientsReached: aggregates._sum.totalRecipients ?? 0,
      successfulDeliveries: aggregates._sum.successfulDeliveries ?? 0,
      failedDeliveries: aggregates._sum.failedDeliveries ?? 0,
      totalReadCount: aggregates._sum.readCount ?? 0,
    },
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getBroadcastDetail = async (broadcastId: string) => {
  if (!isValidUuid(broadcastId)) {
    throw new AppError("Invalid broadcast ID", 400);
  }

  await syncBroadcastDeliveryAndReadStats(broadcastId);

  const [broadcast, deliveryLogs, deliveryStatsRaw, readStatsRaw] =
    await Promise.all([
      prisma.broadcastNotification.findUnique({
        where: { id: broadcastId },
        include: {
          createdByAdmin: {
            select: { id: true, name: true, email: true },
          },
        },
      }),
      prisma.notificationDeliveryLog.findMany({
        where: { broadcastId },
        orderBy: { lastAttemptAt: "desc" },
        take: 100,
      }),
      prisma.notificationDeliveryLog.groupBy({
        by: ["status"],
        where: { broadcastId },
        _count: { _all: true },
      }),
      prisma.userNotification.groupBy({
        by: ["isRead"],
        where: { broadcastId, isDeleted: false },
        _count: { _all: true },
      }),
    ]);

  if (!broadcast) {
    throw new AppError("Broadcast notification not found", 404);
  }

  let readCount = 0;
  let unreadCount = 0;
  for (const r of readStatsRaw) {
    if (r.isRead) readCount = r._count._all;
    else unreadCount = r._count._all;
  }

  const deliveryBreakdown: Record<string, number> = {};
  for (const row of deliveryStatsRaw) {
    deliveryBreakdown[row.status] = row._count._all;
  }

  return {
    broadcast,
    readStats: {
      readCount,
      unreadCount,
      totalInAppCreated: readCount + unreadCount,
    },
    deliveryBreakdown,
    deliveryLogs,
  };
};

export const listBroadcastRecipients = async (
  query: { role?: unknown; search?: unknown; limit?: unknown } = {}
) => {
  const role = String(query.role ?? "all").trim().toLowerCase();
  const search = typeof query.search === "string" ? query.search.trim() : "";
  const take = Math.min(50, Math.max(5, Number(query.limit ?? 30) || 30));

  const searchFilter = search
    ? {
        OR: [
          { firstName: { contains: search, mode: "insensitive" as const } },
          { lastName: { contains: search, mode: "insensitive" as const } },
          { email: { contains: search, mode: "insensitive" as const } },
        ],
      }
    : undefined;

  const [vendors, clients] = await Promise.all([
    role === "client"
      ? []
      : prisma.vendor.findMany({
          where: { ...(searchFilter ? searchFilter : {}) },
          orderBy: { createdAt: "desc" },
          take,
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            verificationStatus: true,
            isActive: true,
            currentTierDisplayName: true,
            isWithdrawalEligible: true,
          },
        }),
    role === "vendor"
      ? []
      : prisma.clientAccount.findMany({
          where: { ...(searchFilter ? searchFilter : {}) },
          orderBy: { createdAt: "desc" },
          take,
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            status: true,
            isActive: true,
            isBlocked: true,
            businessType: true,
          },
        }),
  ]);

  return {
    vendors: vendors.map((v) => ({
      ...v,
      ownerRole: "vendor" as const,
      fullName: `${v.firstName} ${v.lastName}`.trim(),
    })),
    clients: clients.map((c) => ({
      ...c,
      ownerRole: "client" as const,
      fullName: `${c.firstName} ${c.lastName}`.trim(),
    })),
  };
};

export const startBroadcastScheduler = (): void => {
  if (broadcastScheduler) return;
  broadcastScheduler = setInterval(() => {
    void processDueScheduledBroadcasts().catch((err) => {
      console.error(
        "[Broadcast] Scheduled broadcast runner failed:",
        err instanceof Error ? err.message : err
      );
    });
  }, SCHEDULED_POLL_INTERVAL_MS);
  broadcastScheduler.unref?.();
};

export const stopBroadcastScheduler = (): void => {
  if (!broadcastScheduler) return;
  clearInterval(broadcastScheduler);
  broadcastScheduler = null;
};

// Centralized NotificationService facade aligned with Section 6 architecture
export const NotificationService = {
  createNotification: sendNotificationToUser,
  sendToUser: sendNotificationToUser,
  sendToMultipleUsers: sendNotificationToMultipleUsers,
  sendToRole: (
    ownerRole: PushOwnerRole,
    payload: {
      title: string;
      body: string;
      category?: PushNotificationCategory;
      type?: string;
      screen?: string | null;
      data?: Record<string, unknown>;
    }
  ) =>
    resolveBroadcastRecipients({
      audienceType:
        ownerRole === "client"
          ? "ALL_CLIENTS"
          : ownerRole === "vendor"
            ? "ALL_VENDORS"
            : "ALL_USERS",
    }).then((targets) =>
      sendNotificationToMultipleUsers(targets, {
        category: payload.category ?? "announcement",
        type: payload.type ?? "announcement",
        title: payload.title,
        body: payload.body,
        screen: payload.screen ?? null,
        data: payload.data,
      })
    ),
  sendBroadcast: createBroadcastNotification,
  scheduleBroadcast: createBroadcastNotification,
  getUserNotifications: listUserNotifications,
  getUnreadCount: getUnreadNotificationCount,
  markAsRead: markNotificationRead,
  markAllAsRead: markAllNotificationsRead,
  deleteNotification: deleteUserNotification,
  getBroadcastHistory,
  retryFailedDelivery: retryFailedBroadcastDeliveries,
};
