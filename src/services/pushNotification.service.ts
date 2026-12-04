import type {
  Prisma,
  PushNotificationCategory,
  PushOwnerRole,
  PushPlatform,
} from "@prisma/client";
import {
  isDatabaseDisconnecting,
  prisma,
  registerBeforeDisconnectHook,
} from "../config/database.js";
import { env } from "../config/env.js";
import { AppError } from "../middleware/errorHandler.js";
import type { AuthenticatedPushPrincipal } from "../middleware/pushAuthMiddleware.js";
import { isValidUuid } from "../middleware/vendorAdminMiddleware.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";

const EXPO_PUSH_SEND_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_PUSH_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
const EXPO_PUSH_CHUNK_SIZE = 100;
const EXPO_RECEIPTS_CHUNK_SIZE = 300;
const EXPO_HTTP_TIMEOUT_MS = 15_000;
const EXPO_MAX_RETRIES = 2;
const RECEIPT_POLL_INTERVAL_MS = 15 * 60 * 1000;
const OUTBOX_POLL_INTERVAL_MS = 20 * 1000;
const MAX_OUTBOX_RETRIES = 5;

const EXPO_TOKEN_REGEX = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/;

export const ALL_NOTIFICATION_CATEGORIES = new Set<PushNotificationCategory>([
  "payment",
  "admin_response",
  "withdrawal",
  "kyc",
  "account",
  "tier",
  "announcement",
  "wallet",
  "maintenance",
  "promotion",
  "system",
]);

let receiptScheduler: ReturnType<typeof setInterval> | null = null;
let outboxScheduler: ReturnType<typeof setInterval> | null = null;

type ExpoTransportOverride = (url: string, payload: unknown) => Promise<unknown>;
let expoTransportForTests: ExpoTransportOverride | null = null;

export const setExpoTransportForTests = (fn: ExpoTransportOverride | null): void => {
  expoTransportForTests = fn;
};

export type PushNotificationPriority = "default" | "normal" | "high";

export interface ExpoPushMessage {
  to: string;
  title?: string;
  subtitle?: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: "default" | null;
  ttl?: number;
  expiration?: number;
  priority?: PushNotificationPriority;
  badge?: number;
  channelId?: string;
  categoryId?: string;
  mutableContent?: boolean;
  richContent?: { image?: string };
  _notificationId?: string | null;
  _broadcastId?: string | null;
  _deviceTokenId?: string | null;
  _ownerRole?: PushOwnerRole;
  _userId?: string | null;
}

export interface ExpoPushTicket {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: {
    error?:
      | "DeviceNotRegistered"
      | "MessageTooBig"
      | "MessageRateExceeded"
      | "MismatchSenderId"
      | "InvalidCredentials"
      | string;
    [key: string]: unknown;
  };
}

export interface ExpoPushReceipt {
  status: "ok" | "error";
  message?: string;
  details?: {
    error?: string;
    [key: string]: unknown;
  };
}

export interface RegisterDeviceTokenInput {
  expoPushToken: unknown;
  platform: unknown;
  deviceId?: unknown;
  deviceName?: unknown;
  appVersion?: unknown;
}

export interface NotifyUserInput {
  ownerRole: PushOwnerRole;
  userId: string;
  category: PushNotificationCategory;
  type: string;
  title: string;
  body: string;
  screen?: string | null;
  channelId?: string;
  priority?: PushNotificationPriority;
  imageUrl?: string | null;
  relatedTransactionId?: string | null;
  broadcastId?: string | null;
  idempotencyKey?: string | null;
  data?: Record<string, unknown>;
}

export const isValidExpoPushToken = (token: string): boolean =>
  EXPO_TOKEN_REGEX.test(token.trim());

const maskToken = (token: string): string => {
  const trimmed = token.trim();
  if (trimmed.length <= 16) return "[redacted-token]";
  return `${trimmed.slice(0, 18)}...${trimmed.slice(-5)}`;
};

const normalizePlatform = (raw: unknown): PushPlatform => {
  const val = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (val === "ios" || val === "android" || val === "web") {
    return val;
  }
  throw new AppError("platform must be one of: ios, android, web", 400);
};

const normalizeOptionalText = (
  value: unknown,
  maxLength = 160
): string | null => {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
};

const buildOwnerWhere = (principal: {
  ownerRole: PushOwnerRole;
  userId: string;
}): Prisma.PushDeviceTokenWhereInput => {
  if (principal.ownerRole === "vendor") {
    return { ownerRole: "vendor", vendorId: principal.userId };
  }
  if (principal.ownerRole === "admin") {
    return { ownerRole: "admin", adminId: principal.userId };
  }
  return { ownerRole: "client", clientId: principal.userId };
};

const buildNotificationOwnerWhere = (principal: {
  ownerRole: PushOwnerRole;
  userId: string;
}): Prisma.UserNotificationWhereInput => {
  if (principal.ownerRole === "vendor") {
    return { ownerRole: "vendor", vendorId: principal.userId };
  }
  if (principal.ownerRole === "admin") {
    return { ownerRole: "admin", adminId: principal.userId };
  }
  return { ownerRole: "client", clientId: principal.userId };
};

const buildOwnerRelationData = (ownerRole: PushOwnerRole, userId: string) => ({
  ownerRole,
  vendorId: ownerRole === "vendor" ? userId : null,
  adminId: ownerRole === "admin" ? userId : null,
  clientId: ownerRole === "client" ? userId : null,
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const buildExpoHeaders = (): Record<string, string> => {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Encoding": "gzip, deflate",
    "Content-Type": "application/json",
  };
  if (env.expoAccessToken) {
    headers.Authorization = `Bearer ${env.expoAccessToken}`;
  }
  return headers;
};

export const fetchExpoWithRetry = async <T>(
  url: string,
  payload: unknown
): Promise<T> => {
  if (expoTransportForTests) {
    return (await expoTransportForTests(url, payload)) as T;
  }

  let lastError: unknown = null;

  for (let attempt = 0; attempt <= EXPO_MAX_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), EXPO_HTTP_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: buildExpoHeaders(),
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      clearTimeout(timer);

      const rawText = await response.text();
      let parsed: unknown = null;
      if (rawText) {
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = null;
        }
      }

      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(
          `Expo Push API transient HTTP ${response.status}`
        );
        if (attempt < EXPO_MAX_RETRIES) {
          await sleep(350 * 2 ** attempt);
          continue;
        }
        throw lastError;
      }

      if (!response.ok || !parsed) {
        throw new Error(
          `Expo Push API error HTTP ${response.status}: ${rawText.slice(0, 200)}`
        );
      }

      return parsed as T;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < EXPO_MAX_RETRIES) {
        await sleep(350 * 2 ** attempt);
        continue;
      }
      throw lastError;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Expo Push API request failed");
};

const deactivateTokens = async (
  tokens: string[],
  reason: string
): Promise<void> => {
  if (tokens.length === 0) return;
  await prisma.pushDeviceToken.updateMany({
    where: { expoPushToken: { in: tokens } },
    data: {
      isActive: false,
      lastError: reason.slice(0, 240),
      deactivatedAt: new Date(),
    },
  });
};

export const registerDeviceToken = async (
  principal: AuthenticatedPushPrincipal,
  input: RegisterDeviceTokenInput
) => {
  const expoPushToken = String(input.expoPushToken ?? "").trim();
  if (!isValidExpoPushToken(expoPushToken)) {
    throw new AppError(
      "expoPushToken must be a valid Expo push token (ExponentPushToken[...] or ExpoPushToken[...]).",
      400
    );
  }

  const platform = normalizePlatform(input.platform);
  const deviceId = normalizeOptionalText(input.deviceId, 160);
  const deviceName = normalizeOptionalText(input.deviceName, 160);
  const appVersion = normalizeOptionalText(input.appVersion, 60);
  const relation = buildOwnerRelationData(principal.ownerRole, principal.userId);
  const now = new Date();

  const saved = await prisma.pushDeviceToken.upsert({
    where: { expoPushToken },
    create: {
      expoPushToken,
      ...relation,
      platform,
      deviceId,
      deviceName,
      appVersion,
      isActive: true,
      failureCount: 0,
      lastError: null,
      lastRegisteredAt: now,
      deactivatedAt: null,
    },
    update: {
      ...relation,
      platform,
      deviceId,
      deviceName,
      appVersion,
      isActive: true,
      failureCount: 0,
      lastError: null,
      lastRegisteredAt: now,
      deactivatedAt: null,
    },
    select: {
      id: true,
      ownerRole: true,
      platform: true,
      deviceId: true,
      deviceName: true,
      appVersion: true,
      isActive: true,
      lastRegisteredAt: true,
      updatedAt: true,
    },
  });

  console.info(
    `[Push] Registered device token (${platform}) for ${principal.ownerRole}:${principal.userId} [${maskToken(expoPushToken)}]`
  );

  return saved;
};

export const unregisterDeviceToken = async (
  principal: AuthenticatedPushPrincipal,
  rawToken: unknown
) => {
  const expoPushToken = String(rawToken ?? "").trim();
  if (!expoPushToken || !isValidExpoPushToken(expoPushToken)) {
    throw new AppError("Valid expoPushToken is required to unregister.", 400);
  }

  const result = await prisma.pushDeviceToken.updateMany({
    where: {
      expoPushToken,
      ...buildOwnerWhere(principal),
    },
    data: {
      isActive: false,
      deactivatedAt: new Date(),
      lastError: "Unregistered by authenticated user sign-out",
    },
  });

  console.info(
    `[Push] Unregistered token (${result.count} updated) for ${principal.ownerRole}:${principal.userId} [${maskToken(expoPushToken)}]`
  );

  return {
    unregistered: result.count > 0,
    updatedCount: result.count,
  };
};

export interface PushDeliveryAttemptResult {
  notificationId: string | null;
  broadcastId: string | null;
  ownerRole?: PushOwnerRole;
  userId?: string | null;
  deviceTokenId: string | null;
  expoPushToken: string;
  status: "sent_ticket" | "failed";
  ticketId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  providerResponse: Record<string, unknown>;
}

export const sendPushNotifications = async (
  messages: ExpoPushMessage[],
  options: { skipDeliveryLog?: boolean } = {}
): Promise<{
  sentCount: number;
  okTicketIds: string[];
  deviceNotRegisteredTokens: string[];
  failedCount: number;
  deliveryResults: PushDeliveryAttemptResult[];
}> => {
  const validMessages = messages.filter(
    (msg) =>
      typeof msg.to === "string" &&
      isValidExpoPushToken(msg.to) &&
      typeof msg.body === "string" &&
      msg.body.trim().length > 0
  );

  if (validMessages.length === 0) {
    return {
      sentCount: 0,
      okTicketIds: [],
      deviceNotRegisteredTokens: [],
      failedCount: 0,
      deliveryResults: [],
    };
  }

  const okTicketIds: string[] = [];
  const deadTokens: string[] = [];
  const receiptRowsToCreate: Prisma.PushReceiptLogCreateManyInput[] = [];
  const deliveryLogsToCreate: Prisma.NotificationDeliveryLogCreateManyInput[] = [];
  const deliveryResults: PushDeliveryAttemptResult[] = [];
  const touchedOkTokens: string[] = [];
  let failedCount = 0;

  for (let i = 0; i < validMessages.length; i += EXPO_PUSH_CHUNK_SIZE) {
    const chunk = validMessages.slice(i, i + EXPO_PUSH_CHUNK_SIZE);
    const wirePayload = chunk.map(
      ({
        _notificationId,
        _broadcastId,
        _deviceTokenId,
        _ownerRole,
        _userId,
        ...msg
      }) => ({
        sound: "default" as const,
        priority: "high" as const,
        channelId: "default",
        ttl: 60 * 60 * 24,
        ...msg,
      })
    );

    try {
      const response = await fetchExpoWithRetry<{
        data?: ExpoPushTicket[];
        errors?: Array<{ code?: string; message?: string }>;
      }>(EXPO_PUSH_SEND_URL, wirePayload);

      const tickets = Array.isArray(response.data) ? response.data : [];
      if (tickets.length === 0 && Array.isArray(response.errors)) {
        failedCount += chunk.length;
        const batchErrMsg = response.errors
          .map((e) => `${e.code ?? "Error"}: ${e.message ?? ""}`)
          .join("; ")
          .slice(0, 240);
        for (const sourceMsg of chunk) {
          const item: PushDeliveryAttemptResult = {
            notificationId: sourceMsg._notificationId ?? null,
            broadcastId: sourceMsg._broadcastId ?? null,
            ownerRole: sourceMsg._ownerRole,
            userId: sourceMsg._userId ?? null,
            deviceTokenId: sourceMsg._deviceTokenId ?? null,
            expoPushToken: sourceMsg.to,
            status: "failed",
            ticketId: null,
            errorCode: "ExpoBatchRejected",
            errorMessage: batchErrMsg || "Expo Push batch rejected",
            providerResponse: { errors: response.errors } as Record<string, unknown>,
          };
          deliveryResults.push(item);
          if (!options.skipDeliveryLog && item.userId && item.ownerRole) {
            deliveryLogsToCreate.push({
              notificationId: item.notificationId,
              broadcastId: item.broadcastId,
              ownerRole: item.ownerRole,
              userId: item.userId,
              deviceTokenId: item.deviceTokenId,
              expoPushToken: item.expoPushToken,
              provider: "expo",
              status: "failed",
              ticketId: null,
              providerResponse: item.providerResponse as Prisma.InputJsonValue,
              errorCode: item.errorCode,
              errorMessage: item.errorMessage,
            });
          }
        }
        console.error("[Push] Expo Push batch rejected:", response.errors);
        continue;
      }

      tickets.forEach((ticket, idx) => {
        const sourceMsg = chunk[idx];
        if (!sourceMsg) return;

        if (ticket.status === "ok" && ticket.id) {
          okTicketIds.push(ticket.id);
          touchedOkTokens.push(sourceMsg.to);
          receiptRowsToCreate.push({
            ticketId: ticket.id,
            notificationId: sourceMsg._notificationId ?? null,
            expoPushToken: sourceMsg.to,
            status: "pending",
          });
          const okItem: PushDeliveryAttemptResult = {
            notificationId: sourceMsg._notificationId ?? null,
            broadcastId: sourceMsg._broadcastId ?? null,
            ownerRole: sourceMsg._ownerRole,
            userId: sourceMsg._userId ?? null,
            deviceTokenId: sourceMsg._deviceTokenId ?? null,
            expoPushToken: sourceMsg.to,
            status: "sent_ticket",
            ticketId: ticket.id,
            errorCode: null,
            errorMessage: null,
            providerResponse: ticket as unknown as Record<string, unknown>,
          };
          deliveryResults.push(okItem);
          if (!options.skipDeliveryLog && okItem.userId && okItem.ownerRole) {
            deliveryLogsToCreate.push({
              notificationId: okItem.notificationId,
              broadcastId: okItem.broadcastId,
              ownerRole: okItem.ownerRole,
              userId: okItem.userId,
              deviceTokenId: okItem.deviceTokenId,
              expoPushToken: okItem.expoPushToken,
              provider: "expo",
              status: "sent_ticket",
              ticketId: okItem.ticketId,
              providerResponse: okItem.providerResponse as Prisma.InputJsonValue,
            });
          }
        } else {
          failedCount += 1;
          const errCode = ticket.details?.error ?? "UnknownExpoTicketError";
          const errMsg = ticket.message ?? errCode;
          if (errCode === "DeviceNotRegistered") {
            deadTokens.push(sourceMsg.to);
          } else {
            void prisma.pushDeviceToken
              .updateMany({
                where: { expoPushToken: sourceMsg.to },
                data: {
                  failureCount: { increment: 1 },
                  lastError: String(errMsg).slice(0, 240),
                },
              })
              .catch(() => undefined);
          }
          const failItem: PushDeliveryAttemptResult = {
            notificationId: sourceMsg._notificationId ?? null,
            broadcastId: sourceMsg._broadcastId ?? null,
            ownerRole: sourceMsg._ownerRole,
            userId: sourceMsg._userId ?? null,
            deviceTokenId: sourceMsg._deviceTokenId ?? null,
            expoPushToken: sourceMsg.to,
            status: "failed",
            ticketId: null,
            errorCode: String(errCode).slice(0, 120),
            errorMessage: String(errMsg).slice(0, 240),
            providerResponse: ticket as unknown as Record<string, unknown>,
          };
          deliveryResults.push(failItem);
          if (!options.skipDeliveryLog && failItem.userId && failItem.ownerRole) {
            deliveryLogsToCreate.push({
              notificationId: failItem.notificationId,
              broadcastId: failItem.broadcastId,
              ownerRole: failItem.ownerRole,
              userId: failItem.userId,
              deviceTokenId: failItem.deviceTokenId,
              expoPushToken: failItem.expoPushToken,
              provider: "expo",
              status: "failed",
              ticketId: null,
              providerResponse: failItem.providerResponse as Prisma.InputJsonValue,
              errorCode: failItem.errorCode,
              errorMessage: failItem.errorMessage,
            });
          }
          console.warn(
            `[Push] Ticket error for ${maskToken(sourceMsg.to)}: ${errCode}`
          );
        }
      });
    } catch (err) {
      failedCount += chunk.length;
      const errMessage =
        err instanceof Error ? err.message.slice(0, 240) : "Expo push HTTP failure";
      for (const sourceMsg of chunk) {
        const failItem: PushDeliveryAttemptResult = {
          notificationId: sourceMsg._notificationId ?? null,
          broadcastId: sourceMsg._broadcastId ?? null,
          ownerRole: sourceMsg._ownerRole,
          userId: sourceMsg._userId ?? null,
          deviceTokenId: sourceMsg._deviceTokenId ?? null,
          expoPushToken: sourceMsg.to,
          status: "failed",
          ticketId: null,
          errorCode: "ExpoHttpFailure",
          errorMessage: errMessage,
          providerResponse: { error: errMessage },
        };
        deliveryResults.push(failItem);
        if (!options.skipDeliveryLog && failItem.userId && failItem.ownerRole) {
          deliveryLogsToCreate.push({
            notificationId: failItem.notificationId,
            broadcastId: failItem.broadcastId,
            ownerRole: failItem.ownerRole,
            userId: failItem.userId,
            deviceTokenId: failItem.deviceTokenId,
            expoPushToken: failItem.expoPushToken,
            provider: "expo",
            status: "failed",
            ticketId: null,
            providerResponse: failItem.providerResponse as Prisma.InputJsonValue,
            errorCode: failItem.errorCode,
            errorMessage: failItem.errorMessage,
          });
        }
      }
      console.error(
        `[Push] Failed sending chunk (${chunk.length} messages):`,
        errMessage
      );
    }
  }

  if (receiptRowsToCreate.length > 0) {
    await prisma.pushReceiptLog
      .createMany({
        data: receiptRowsToCreate,
        skipDuplicates: true,
      })
      .catch((err) => {
        console.error(
          "[Push] Failed saving push receipt logs:",
          err instanceof Error ? err.message : err
        );
      });
  }

  if (deliveryLogsToCreate.length > 0) {
    await prisma.notificationDeliveryLog
      .createMany({ data: deliveryLogsToCreate })
      .catch((err) => {
        console.error(
          "[Push] Failed saving delivery logs:",
          err instanceof Error ? err.message : err
        );
      });
  }

  if (touchedOkTokens.length > 0) {
    await prisma.pushDeviceToken
      .updateMany({
        where: { expoPushToken: { in: [...new Set(touchedOkTokens)] } },
        data: { lastNotifiedAt: new Date(), failureCount: 0, lastError: null },
      })
      .catch(() => undefined);
  }

  if (deadTokens.length > 0) {
    await deactivateTokens([...new Set(deadTokens)], "DeviceNotRegistered");
  }

  if (okTicketIds.length > 0 && !expoTransportForTests) {
    const delayedIds = [...okTicketIds];
    const delayedTimer = setTimeout(() => {
      void checkPushReceipts(delayedIds).catch(() => undefined);
    }, 20_000);
    delayedTimer.unref?.();
  }

  console.info(
    `[Push] Dispatched ${validMessages.length} push messages -> okTickets=${okTicketIds.length}, failed=${failedCount}, deactivated=${deadTokens.length}`
  );

  return {
    sentCount: validMessages.length,
    okTicketIds,
    deviceNotRegisteredTokens: [...new Set(deadTokens)],
    failedCount,
    deliveryResults,
  };
};

export const sendPushNotification = async (message: ExpoPushMessage) =>
  sendPushNotifications([message]);

export const checkPushReceipts = async (
  explicitTicketIds?: string[]
): Promise<{
  checkedCount: number;
  okCount: number;
  errorCount: number;
  deactivatedCount: number;
}> => {
  const targetLogs = explicitTicketIds?.length
    ? await prisma.pushReceiptLog.findMany({
        where: { ticketId: { in: explicitTicketIds }, status: "pending" },
        take: EXPO_RECEIPTS_CHUNK_SIZE,
      })
    : await prisma.pushReceiptLog.findMany({
        where: {
          status: "pending",
          createdAt: { lt: new Date(Date.now() - 10_000) },
        },
        orderBy: { createdAt: "asc" },
        take: EXPO_RECEIPTS_CHUNK_SIZE,
      });

  if (targetLogs.length === 0) {
    return {
      checkedCount: 0,
      okCount: 0,
      errorCount: 0,
      deactivatedCount: 0,
    };
  }

  const logByTicket = new Map(targetLogs.map((row) => [row.ticketId, row]));
  const ids = targetLogs.map((row) => row.ticketId);
  let okCount = 0;
  let errorCount = 0;
  const deadTokens = new Set<string>();

  for (let i = 0; i < ids.length; i += EXPO_RECEIPTS_CHUNK_SIZE) {
    const chunkIds = ids.slice(i, i + EXPO_RECEIPTS_CHUNK_SIZE);
    try {
      const resp = await fetchExpoWithRetry<{
        data?: Record<string, ExpoPushReceipt>;
      }>(EXPO_PUSH_RECEIPTS_URL, { ids: chunkIds });

      const receiptMap = resp.data ?? {};
      const now = new Date();

      for (const ticketId of chunkIds) {
        const receipt = receiptMap[ticketId];
        if (!receipt) continue;
        const logRow = logByTicket.get(ticketId);
        if (!logRow) continue;

        if (receipt.status === "ok") {
          okCount += 1;
          await prisma.pushReceiptLog.update({
            where: { ticketId },
            data: { status: "ok", checkedAt: now },
          });
          await prisma.notificationDeliveryLog
            .updateMany({
              where: { ticketId },
              data: {
                status: "ok",
                providerResponse: receipt as unknown as Prisma.InputJsonValue,
                lastAttemptAt: now,
              },
            })
            .catch(() => undefined);
        } else {
          errorCount += 1;
          const errCode = receipt.details?.error ?? "UnknownExpoReceiptError";
          const errMsg = receipt.message ?? errCode;
          if (errCode === "DeviceNotRegistered") {
            deadTokens.add(logRow.expoPushToken);
          }
          await prisma.pushReceiptLog.update({
            where: { ticketId },
            data: {
              status: "error",
              errorCode: String(errCode).slice(0, 120),
              errorMessage: String(errMsg).slice(0, 240),
              checkedAt: now,
            },
          });
          await prisma.notificationDeliveryLog
            .updateMany({
              where: { ticketId },
              data: {
                status: "failed",
                errorCode: String(errCode).slice(0, 120),
                errorMessage: String(errMsg).slice(0, 240),
                providerResponse: receipt as unknown as Prisma.InputJsonValue,
                lastAttemptAt: now,
              },
            })
            .catch(() => undefined);
        }
      }
    } catch (err) {
      console.error(
        "[Push] Failed fetching receipts:",
        err instanceof Error ? err.message : err
      );
    }
  }

  if (deadTokens.size > 0) {
    await deactivateTokens(
      [...deadTokens],
      "DeviceNotRegistered (Expo receipt)"
    );
  }

  return {
    checkedCount: targetLogs.length,
    okCount,
    errorCount,
    deactivatedCount: deadTokens.size,
  };
};

export const defaultChannelForCategory = (
  category: PushNotificationCategory
): string => {
  switch (category) {
    case "payment":
    case "wallet":
      return "payments";
    case "admin_response":
      return "admin_updates";
    case "withdrawal":
      return "withdrawals";
    case "kyc":
    case "account":
    case "tier":
      return "account_kyc";
    case "announcement":
    case "maintenance":
    case "promotion":
    case "system":
    default:
      return "announcements";
  }
};

export const syncBroadcastDeliveryAndReadStats = async (
  broadcastId: string
): Promise<void> => {
  if (!isValidUuid(broadcastId)) return;
  const [readCount, logs] = await Promise.all([
    prisma.userNotification.count({
      where: { broadcastId, isRead: true, isDeleted: false },
    }),
    prisma.notificationDeliveryLog.groupBy({
      by: ["status"],
      where: { broadcastId },
      _count: { _all: true },
    }),
  ]);

  let successfulDeliveries = 0;
  let failedDeliveries = 0;
  for (const row of logs) {
    if (row.status === "ok" || row.status === "sent_ticket") {
      successfulDeliveries += row._count._all;
    } else if (row.status === "failed") {
      failedDeliveries += row._count._all;
    }
  }

  await prisma.broadcastNotification
    .update({
      where: { id: broadcastId },
      data: { readCount, successfulDeliveries, failedDeliveries },
    })
    .catch(() => undefined);
};

export const sendNotificationToUser = async (
  input: NotifyUserInput
): Promise<{
  notificationId: string;
  pushDispatched: number;
  failedCount: number;
  deduplicated?: boolean;
}> => {
  try {
    if (!isValidUuid(input.userId)) {
      return { notificationId: "", pushDispatched: 0, failedCount: 0 };
    }

    const cleanIdemKey = input.idempotencyKey?.trim() || null;
    if (cleanIdemKey) {
      const existing = await prisma.userNotification.findUnique({
        where: { idempotencyKey: cleanIdemKey },
      });
      if (existing) {
        return {
          notificationId: existing.id,
          pushDispatched: 0,
          failedCount: 0,
          deduplicated: true,
        };
      }
    }

    const cleanImageUrl = input.imageUrl?.trim() || null;
    const structuredData: Record<string, unknown> = {
      ...(input.data ?? {}),
      category: input.category,
      type: input.type,
      screen: input.screen ?? null,
      ...(cleanImageUrl ? { imageUrl: cleanImageUrl } : {}),
      ...(input.relatedTransactionId
        ? { relatedTransactionId: input.relatedTransactionId }
        : {}),
      ...(input.broadcastId ? { broadcastId: input.broadcastId } : {}),
    };

    let created;
    try {
      created = await prisma.userNotification.create({
        data: {
          ...buildOwnerRelationData(input.ownerRole, input.userId),
          category: input.category,
          type: input.type,
          title: input.title,
          body: input.body,
          priority: input.priority ?? "high",
          imageUrl: cleanImageUrl,
          screen: input.screen ?? null,
          relatedTransactionId: input.relatedTransactionId ?? null,
          broadcastId: input.broadcastId ?? null,
          idempotencyKey: cleanIdemKey,
          data: structuredData as Prisma.InputJsonValue,
        },
      });
    } catch (createErr) {
      if (
        cleanIdemKey &&
        typeof createErr === "object" &&
        createErr !== null &&
        "code" in createErr &&
        (createErr as { code?: string }).code === "P2002"
      ) {
        const existing = await prisma.userNotification.findUnique({
          where: { idempotencyKey: cleanIdemKey },
        });
        if (existing) {
          return {
            notificationId: existing.id,
            pushDispatched: 0,
            failedCount: 0,
            deduplicated: true,
          };
        }
      }
      throw createErr;
    }

    const enrichedPayloadData = {
      ...structuredData,
      notificationId: created.id,
      createdAt: created.createdAt.toISOString(),
    };

    // Real-time socket push so foreground UI updates immediately
    emitRealtimeEvent({
      event: "notification:new",
      includeAdmins: false,
      ...(input.ownerRole === "vendor" ? { vendorId: input.userId } : {}),
      ...(input.ownerRole === "admin" ? { adminId: input.userId } : {}),
      ...(input.ownerRole === "client" ? { clientId: input.userId } : {}),
      payload: {
        notification: {
          id: created.id,
          category: created.category,
          type: created.type,
          title: created.title,
          body: created.body,
          priority: created.priority,
          imageUrl: created.imageUrl,
          relatedTransactionId: created.relatedTransactionId,
          broadcastId: created.broadcastId,
          screen: created.screen,
          data: enrichedPayloadData,
          isRead: created.isRead,
          createdAt: created.createdAt,
        },
      },
    });

    const [activeTokens, unreadCount] = await Promise.all([
      prisma.pushDeviceToken.findMany({
        where: {
          ...buildOwnerWhere({
            ownerRole: input.ownerRole,
            userId: input.userId,
          }),
          isActive: true,
        },
        select: { id: true, expoPushToken: true },
      }),
      prisma.userNotification.count({
        where: {
          ...buildNotificationOwnerWhere({
            ownerRole: input.ownerRole,
            userId: input.userId,
          }),
          isDeleted: false,
          isRead: false,
        },
      }),
    ]);

    if (activeTokens.length === 0) {
      return { notificationId: created.id, pushDispatched: 0, failedCount: 0 };
    }

    const channelId = input.channelId ?? defaultChannelForCategory(input.category);
    const messages: ExpoPushMessage[] = activeTokens.map((t) => ({
      to: t.expoPushToken,
      title: input.title,
      body: input.body,
      sound: "default",
      priority: input.priority ?? "high",
      channelId,
      badge: Math.min(99, unreadCount),
      ...(cleanImageUrl
        ? { mutableContent: true, richContent: { image: cleanImageUrl } }
        : {}),
      data: enrichedPayloadData,
      _notificationId: created.id,
      _broadcastId: input.broadcastId ?? null,
      _deviceTokenId: t.id,
      _ownerRole: input.ownerRole,
      _userId: input.userId,
    }));

    const pushRes = await sendPushNotifications(messages);
    if (pushRes.okTicketIds.length > 0) {
      await prisma.userNotification
        .updateMany({
          where: { id: created.id },
          data: { pushSent: true },
        })
        .catch(() => undefined);
    }

    return {
      notificationId: created.id,
      pushDispatched: pushRes.okTicketIds.length,
      failedCount: pushRes.failedCount,
    };
  } catch (err) {
    console.error(
      `[Push] sendNotificationToUser error (${input.ownerRole}:${input.userId}):`,
      err instanceof Error ? err.message : err
    );
    return { notificationId: "", pushDispatched: 0, failedCount: 0 };
  }
};

export const sendNotificationToMultipleUsers = async (
  targets: Array<{ ownerRole: PushOwnerRole; userId: string }>,
  payload: Omit<NotifyUserInput, "ownerRole" | "userId">
) => {
  const uniqueMap = new Map<string, { ownerRole: PushOwnerRole; userId: string }>();
  for (const t of targets) {
    if (t.userId && isValidUuid(t.userId)) {
      uniqueMap.set(`${t.ownerRole}:${t.userId}`, t);
    }
  }

  const results = await Promise.all(
    [...uniqueMap.values()].map((t) =>
      sendNotificationToUser({
        ownerRole: t.ownerRole,
        userId: t.userId,
        ...payload,
      })
    )
  );

  return {
    targetedUsers: uniqueMap.size,
    pushDispatched: results.reduce((sum, r) => sum + r.pushDispatched, 0),
    failedCount: results.reduce((sum, r) => sum + r.failedCount, 0),
  };
};

export const notifyActiveAdmins = (
  payload: Omit<NotifyUserInput, "ownerRole" | "userId">
) => {
  if (isDatabaseDisconnecting()) {
    return Promise.resolve({ targetedUsers: 0, pushDispatched: 0 });
  }
  return trackBackgroundPushTask(
    (async () => {
      try {
        const admins = await prisma.adminAccount.findMany({
          where: {
            isActive: true,
            role: { in: ["admin", "super_admin"] },
          },
          select: { id: true },
        });

        if (admins.length === 0 || isDatabaseDisconnecting()) {
          return { targetedUsers: 0, pushDispatched: 0 };
        }

        return await sendNotificationToMultipleUsers(
          admins.map((a) => ({ ownerRole: "admin", userId: a.id })),
          payload
        );
      } catch (err) {
        if (!isDatabaseDisconnecting()) {
          console.error(
            "[Push] notifyActiveAdmins failed:",
            err instanceof Error ? err.message : err
          );
        }
        return { targetedUsers: 0, pushDispatched: 0 };
      }
    })()
  );
};

export const broadcastAnnouncementToRole = async ({
  ownerRole,
  title,
  body,
  category = "announcement",
  type = "announcement",
  screen = "/(vendor)/dashboard",
  data = {},
}: {
  ownerRole: PushOwnerRole;
  title: string;
  body: string;
  category?: PushNotificationCategory;
  type?: string;
  screen?: string | null;
  data?: Record<string, unknown>;
}) => {
  let ids: string[] = [];
  if (ownerRole === "vendor") {
    const vendors = await prisma.vendor.findMany({
      where: { isActive: true, isEmailVerified: true },
      select: { id: true },
    });
    ids = vendors.map((v) => v.id);
  } else if (ownerRole === "client") {
    const clients = await prisma.clientAccount.findMany({
      where: { isActive: true, isBlocked: false, status: "active" },
      select: { id: true },
    });
    ids = clients.map((c) => c.id);
  } else {
    const admins = await prisma.adminAccount.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    ids = admins.map((a) => a.id);
  }

  return sendNotificationToMultipleUsers(
    ids.map((userId) => ({ ownerRole, userId })),
    { category, type, title, body, screen, data }
  );
};

export const listUserNotifications = async (
  principal: AuthenticatedPushPrincipal,
  query: { page?: unknown; limit?: unknown; category?: unknown; unreadOnly?: unknown } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    25,
    100
  );

  const where: Prisma.UserNotificationWhereInput = {
    ...buildNotificationOwnerWhere(principal),
    isDeleted: false,
  };

  if (
    typeof query.category === "string" &&
    ALL_NOTIFICATION_CATEGORIES.has(query.category as PushNotificationCategory)
  ) {
    where.category = query.category as PushNotificationCategory;
  }

  if (String(query.unreadOnly ?? "").toLowerCase() === "true") {
    where.isRead = false;
  }

  const [notifications, total, unreadCount, activeDevicesCount] = await Promise.all([
    prisma.userNotification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.userNotification.count({ where }),
    prisma.userNotification.count({
      where: {
        ...buildNotificationOwnerWhere(principal),
        isDeleted: false,
        isRead: false,
      },
    }),
    prisma.pushDeviceToken.count({
      where: {
        ...buildOwnerWhere(principal),
        isActive: true,
      },
    }),
  ]);

  return {
    notifications,
    unreadCount,
    activeDevicesCount,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getUnreadNotificationCount = async (
  principal: AuthenticatedPushPrincipal
) => {
  const unreadCount = await prisma.userNotification.count({
    where: {
      ...buildNotificationOwnerWhere(principal),
      isDeleted: false,
      isRead: false,
    },
  });
  return { unreadCount };
};

export const getUserNotificationById = async (
  principal: AuthenticatedPushPrincipal,
  notificationId: string
) => {
  if (!isValidUuid(notificationId)) {
    throw new AppError("Invalid notification ID.", 400);
  }
  const notification = await prisma.userNotification.findFirst({
    where: {
      id: notificationId,
      ...buildNotificationOwnerWhere(principal),
      isDeleted: false,
    },
  });
  if (!notification) {
    throw new AppError("Notification not found.", 404);
  }
  return { notification };
};

export const markNotificationRead = async (
  principal: AuthenticatedPushPrincipal,
  notificationId: string
) => {
  if (!isValidUuid(notificationId)) {
    throw new AppError("Invalid notification ID.", 400);
  }

  const existing = await prisma.userNotification.findFirst({
    where: {
      id: notificationId,
      ...buildNotificationOwnerWhere(principal),
      isDeleted: false,
    },
  });
  if (!existing) {
    throw new AppError("Notification not found.", 404);
  }

  const updated = existing.isRead
    ? existing
    : await prisma.userNotification.update({
        where: { id: existing.id },
        data: { isRead: true, readAt: new Date() },
      });

  if (updated.broadcastId && !existing.isRead) {
    void syncBroadcastDeliveryAndReadStats(updated.broadcastId).catch(
      () => undefined
    );
  }

  const unreadCount = await prisma.userNotification.count({
    where: {
      ...buildNotificationOwnerWhere(principal),
      isDeleted: false,
      isRead: false,
    },
  });

  return { notification: updated, unreadCount };
};

export const markAllNotificationsRead = async (
  principal: AuthenticatedPushPrincipal
) => {
  const impacted = await prisma.userNotification.findMany({
    where: {
      ...buildNotificationOwnerWhere(principal),
      isDeleted: false,
      isRead: false,
      broadcastId: { not: null },
    },
    select: { broadcastId: true },
  });

  const result = await prisma.userNotification.updateMany({
    where: {
      ...buildNotificationOwnerWhere(principal),
      isDeleted: false,
      isRead: false,
    },
    data: {
      isRead: true,
      readAt: new Date(),
    },
  });

  const broadcastIds = new Set(
    impacted.map((i) => i.broadcastId).filter((v): v is string => Boolean(v))
  );
  for (const bId of broadcastIds) {
    void syncBroadcastDeliveryAndReadStats(bId).catch(() => undefined);
  }

  return {
    updatedCount: result.count,
    unreadCount: 0,
  };
};

export const deleteUserNotification = async (
  principal: AuthenticatedPushPrincipal,
  notificationId: string
) => {
  if (!isValidUuid(notificationId)) {
    throw new AppError("Invalid notification ID.", 400);
  }

  const existing = await prisma.userNotification.findFirst({
    where: {
      id: notificationId,
      ...buildNotificationOwnerWhere(principal),
      isDeleted: false,
    },
  });
  if (!existing) {
    throw new AppError("Notification not found.", 404);
  }

  await prisma.userNotification.update({
    where: { id: existing.id },
    data: { isDeleted: true, deletedAt: new Date() },
  });

  if (existing.broadcastId) {
    void syncBroadcastDeliveryAndReadStats(existing.broadcastId).catch(
      () => undefined
    );
  }

  const unreadCount = await prisma.userNotification.count({
    where: {
      ...buildNotificationOwnerWhere(principal),
      isDeleted: false,
      isRead: false,
    },
  });

  return { deleted: true, id: existing.id, unreadCount };
};

export const enqueueOutboxNotifications = async (
  tx: Prisma.TransactionClient,
  inputs: Array<
    NotifyUserInput & { idempotencyKey: string }
  >
): Promise<string[]> => {
  const valid = inputs.filter(
    (item) => isValidUuid(item.userId) && Boolean(item.idempotencyKey?.trim())
  );
  if (valid.length === 0) return [];

  await tx.notificationOutbox.createMany({
    data: valid.map((item) => ({
      ownerRole: item.ownerRole,
      userId: item.userId,
      category: item.category,
      type: item.type,
      title: item.title,
      body: item.body,
      priority: item.priority ?? "high",
      imageUrl: item.imageUrl ?? null,
      screen: item.screen ?? null,
      channelId: item.channelId ?? defaultChannelForCategory(item.category),
      relatedTransactionId: item.relatedTransactionId ?? null,
      idempotencyKey: item.idempotencyKey.trim(),
      data: (item.data ?? {}) as Prisma.InputJsonValue,
      status: "PENDING",
      retryCount: 0,
      nextRetryAt: new Date(Date.now() + 30_000),
    })),
    skipDuplicates: true,
  });

  return valid.map((v) => v.idempotencyKey.trim());
};

const processOutboxRow = async (row: {
  id: string;
  ownerRole: PushOwnerRole;
  userId: string;
  category: PushNotificationCategory;
  type: string;
  title: string;
  body: string;
  priority: string;
  imageUrl: string | null;
  screen: string | null;
  channelId: string | null;
  relatedTransactionId: string | null;
  idempotencyKey: string;
  data: Prisma.JsonValue;
  retryCount: number;
}): Promise<boolean> => {
  const claim = await prisma.notificationOutbox.updateMany({
    where: { id: row.id, status: "PENDING" },
    data: { status: "PROCESSED", processedAt: new Date() },
  });
  if (claim.count !== 1) return false;

  try {
    await sendNotificationToUser({
      ownerRole: row.ownerRole,
      userId: row.userId,
      category: row.category,
      type: row.type,
      title: row.title,
      body: row.body,
      priority: (row.priority as PushNotificationPriority) || "high",
      imageUrl: row.imageUrl,
      screen: row.screen,
      channelId: row.channelId ?? undefined,
      relatedTransactionId: row.relatedTransactionId,
      idempotencyKey: row.idempotencyKey,
      data:
        row.data && typeof row.data === "object" && !Array.isArray(row.data)
          ? (row.data as Record<string, unknown>)
          : {},
    });
    return true;
  } catch (err) {
    const nextRetry = row.retryCount + 1;
    const exhausted = nextRetry >= MAX_OUTBOX_RETRIES;
    const backoffMs = 5_000 * 2 ** row.retryCount;
    await prisma.notificationOutbox.update({
      where: { id: row.id },
      data: {
        status: exhausted ? "FAILED" : "PENDING",
        retryCount: nextRetry,
        nextRetryAt: new Date(Date.now() + backoffMs),
        lastError:
          err instanceof Error ? err.message.slice(0, 240) : "Outbox send error",
      },
    });
    return false;
  }
};

const activeBackgroundPushTasks = new Set<Promise<unknown>>();

const trackBackgroundPushTask = <T>(promise: Promise<T>): Promise<T> => {
  activeBackgroundPushTasks.add(promise);
  return promise.finally(() => {
    activeBackgroundPushTasks.delete(promise);
  });
};

registerBeforeDisconnectHook(async () => {
  stopPushReceiptScheduler();
  if (activeBackgroundPushTasks.size > 0) {
    await Promise.allSettled(Array.from(activeBackgroundPushTasks));
  }
});

export const flushNotificationOutboxByKeys = (
  keys: string[]
): Promise<void> => {
  const clean = keys.filter(Boolean);
  if (clean.length === 0 || isDatabaseDisconnecting()) {
    return Promise.resolve();
  }
  return trackBackgroundPushTask(
    (async () => {
      try {
        const rows = await prisma.notificationOutbox.findMany({
          where: { idempotencyKey: { in: clean }, status: "PENDING" },
        });
        for (const row of rows) {
          if (isDatabaseDisconnecting()) break;
          await processOutboxRow(row);
        }
      } catch (err) {
        if (!isDatabaseDisconnecting()) {
          console.error(
            "[Push] Outbox flush failed:",
            err instanceof Error ? err.message : err
          );
        }
      }
    })()
  );
};

export const processPendingNotificationOutbox = async (): Promise<number> => {
  const rows = await prisma.notificationOutbox.findMany({
    where: { status: "PENDING", nextRetryAt: { lte: new Date() } },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
  let processed = 0;
  for (const row of rows) {
    if (await processOutboxRow(row)) processed += 1;
  }
  return processed;
};

export const startPushReceiptScheduler = (): void => {
  if (!receiptScheduler) {
    receiptScheduler = setInterval(() => {
      void checkPushReceipts().catch((err) => {
        console.error(
          "[Push] Scheduled receipt poll failed:",
          err instanceof Error ? err.message : err
        );
      });
    }, RECEIPT_POLL_INTERVAL_MS);
    receiptScheduler.unref?.();
  }
  if (!outboxScheduler) {
    outboxScheduler = setInterval(() => {
      void processPendingNotificationOutbox().catch((err) => {
        console.error(
          "[Push] Scheduled outbox poll failed:",
          err instanceof Error ? err.message : err
        );
      });
    }, OUTBOX_POLL_INTERVAL_MS);
    outboxScheduler.unref?.();
  }
};

export const stopPushReceiptScheduler = (): void => {
  if (receiptScheduler) {
    clearInterval(receiptScheduler);
    receiptScheduler = null;
  }
  if (outboxScheduler) {
    clearInterval(outboxScheduler);
    outboxScheduler = null;
  }
};
