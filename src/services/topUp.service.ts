import crypto from "node:crypto";
import type {
  DestinationType,
  PaymentConfirmationStatus,
  PaymentMethodType,
  Prisma,
  TopUpRequestStatus,
} from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import { uploadAssetToCloudinary } from "../utils/cloudinaryUpload.js";
import { resolveVendorCountry } from "../utils/countryCodes.js";
import { runTransaction } from "../utils/dbTransaction.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { logAction } from "./audit.service.js";
import { moveVendorToEndOfQueue } from "./fcfs.service.js";
import { recordFinancialAudit, recordVendorActivity } from "./financialAudit.service.js";
import {
  enqueueOutboxNotifications,
  flushNotificationOutboxByKeys,
  notifyActiveAdmins,
  sendNotificationToUser,
} from "./pushNotification.service.js";
import { recalculateVendorMonthlyTier } from "./tierCalculation.service.js";
import { creditWallet } from "./wallet.service.js";

const generatePrefixedId = (prefix: string): string => {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `${prefix}-${ts}-${rand}`;
};

interface SerializedDestinationSnapshot {
  id: string;
  type: DestinationType;
  name: string;
  bankName: string | null;
  accountNumber: string | null;
  branchName: string | null;
  ifscCode: string | null;
  accountHolderName: string | null;
  walletName: string | null;
  walletId: string | null;
  qrCode: string | null;
  minAmount: number;
  maxAmount: number;
  instructions: string | null;
  countryName: string | null;
  countryIso: string | null;
  countryCode: string | null;
  isActive: boolean;
}

interface DestinationAllocation {
  destinationId: string;
  destinationName: string;
  name: string;
  type: DestinationType;
  amount: number;
  assignedAmount: number;
  instructions: string | null;
  destination?: SerializedDestinationSnapshot;
}

interface TopUpAdminResponseJson {
  selectedDestinations?: string[];
  assignedDestinations?: SerializedDestinationSnapshot[];
  destinationAllocations?: DestinationAllocation[];
  approvedAmount?: number;
  adminMessage?: string;
  respondedBy?: string;
  respondedAt?: string;
}

const serializeDestinationSnapshot = (dest: {
  id: string;
  type: DestinationType;
  name: string;
  bankName: string | null;
  accountNumber: string | null;
  branchName: string | null;
  ifscCode: string | null;
  accountHolderName: string | null;
  walletName: string | null;
  walletId: string | null;
  qrCode: string | null;
  minAmount: number;
  maxAmount: number;
  instructions: string | null;
  countryName: string | null;
  countryIso: string | null;
  countryCode: string | null;
  isActive: boolean;
}): SerializedDestinationSnapshot => ({
  id: dest.id,
  type: dest.type,
  name: dest.name,
  bankName: dest.bankName,
  accountNumber: dest.accountNumber,
  branchName: dest.branchName,
  ifscCode: dest.ifscCode,
  accountHolderName: dest.accountHolderName,
  walletName: dest.walletName,
  walletId: dest.walletId,
  qrCode: dest.qrCode,
  minAmount: dest.minAmount,
  maxAmount: dest.maxAmount,
  instructions: dest.instructions,
  countryName: dest.countryName,
  countryIso: dest.countryIso,
  countryCode: dest.countryCode,
  isActive: dest.isActive,
});

const enrichTopUpsWithAssignedDestinations = async <
  T extends { adminResponse: Prisma.JsonValue | null },
>(
  topUps: T[]
): Promise<T[]> => {
  const idsToFetch = new Set<string>();

  for (const item of topUps) {
    if (!item.adminResponse || typeof item.adminResponse !== "object") {
      continue;
    }
    const resp = item.adminResponse as TopUpAdminResponseJson;
    const allocs = Array.isArray(resp.destinationAllocations)
      ? resp.destinationAllocations
      : [];
    const selected = Array.isArray(resp.selectedDestinations)
      ? resp.selectedDestinations
      : [];
    const existingAssigned = Array.isArray(resp.assignedDestinations)
      ? resp.assignedDestinations
      : [];

    for (const id of selected) {
      if (id) idsToFetch.add(id);
    }
    for (const d of existingAssigned) {
      if (d?.id) idsToFetch.add(d.id);
    }
    for (const alloc of allocs) {
      if (alloc?.destinationId) idsToFetch.add(alloc.destinationId);
    }
  }

  if (idsToFetch.size === 0) {
    return topUps;
  }

  const destRows = await prisma.paymentDestination.findMany({
    where: { id: { in: [...idsToFetch] } },
  });
  const destMap = new Map(
    destRows.map((d) => [d.id, serializeDestinationSnapshot(d)])
  );

  return topUps.map((item) => {
    if (!item.adminResponse || typeof item.adminResponse !== "object") {
      return item;
    }
    const resp = item.adminResponse as TopUpAdminResponseJson;
    const selected = Array.isArray(resp.selectedDestinations)
      ? resp.selectedDestinations
      : [];
    const existingAssignedMap = new Map(
      (Array.isArray(resp.assignedDestinations) ? resp.assignedDestinations : []).map(
        (d) => [d.id, d]
      )
    );

    const resolveDest = (id: string, fallback?: SerializedDestinationSnapshot) =>
      destMap.get(id) ?? existingAssignedMap.get(id) ?? fallback;

    const allocs = Array.isArray(resp.destinationAllocations)
      ? resp.destinationAllocations.map((alloc) => {
          const dest = resolveDest(alloc.destinationId, alloc.destination);
          const resolvedAmount = Number(alloc.assignedAmount ?? alloc.amount ?? 0);
          return {
            ...alloc,
            destinationName: dest?.name || alloc.destinationName || alloc.name || "",
            name: dest?.name || alloc.name || alloc.destinationName || "",
            assignedAmount: resolvedAmount,
            amount: Number(alloc.amount ?? alloc.assignedAmount ?? 0),
            instructions: dest?.instructions ?? alloc.instructions ?? null,
            ...(dest ? { destination: dest } : {}),
          };
        })
      : [];

    const allIds = [
      ...new Set([
        ...selected,
        ...allocs.map((a) => a.destinationId),
      ]),
    ].filter(Boolean);

    const assignedDestinations = allIds
      .map((id) => resolveDest(id))
      .filter((d): d is SerializedDestinationSnapshot => Boolean(d));

    return {
      ...item,
      adminResponse: {
        ...resp,
        destinationAllocations: allocs,
        assignedDestinations,
      } as unknown as Prisma.JsonValue,
    };
  });
};

const parseIdArray = (raw: unknown): string[] => {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((x) => String(x).trim()).filter(Boolean);
      }
    } catch {
      return raw
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
    }
  }
  return [];
};

export const createTopUpRequest = async (
  vendorId: string,
  payload: {
    requestedAmount?: number | string;
    preferredPaymentMethod?: string;
    requestedDestinationIds?: unknown;
    selectedDestinationIds?: unknown;
    selectedBankAccountId?: string;
    selectedBankAccountIds?: unknown;
    selectedWalletId?: string;
    selectedWalletIds?: unknown;
    notes?: string;
  }
) => {
  const requestedAmount = Number(payload.requestedAmount);
  if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
    throw new AppError("requestedAmount must be greater than zero", 400);
  }

  const rawMethod = (payload.preferredPaymentMethod || "bank").toLowerCase();
  if (!["bank", "wallet", "both"].includes(rawMethod)) {
    throw new AppError(
      "preferredPaymentMethod must be 'bank', 'wallet', or 'both'",
      400
    );
  }
  const preferredPaymentMethod = rawMethod as PaymentMethodType;

  const vendor = await prisma.vendor.findUnique({
    where: { id: vendorId },
    include: {
      bankAccounts: { where: { isActive: true } },
      wallets: { where: { isActive: true } },
    },
  });
  if (!vendor || !vendor.isActive) {
    throw new AppError("Active vendor account not found", 404);
  }

  const vendorCountry = resolveVendorCountry(vendor);

  const requestedDestIds = [
    ...new Set([
      ...parseIdArray(payload.requestedDestinationIds),
      ...parseIdArray(payload.selectedDestinationIds),
    ]),
  ];

  let requestedDestinationsSnapshot: Array<Record<string, unknown>> = [];
  if (requestedDestIds.length > 0) {
    const dests = await prisma.paymentDestination.findMany({
      where: {
        id: { in: requestedDestIds },
        isActive: true,
      },
    });
    if (dests.length !== requestedDestIds.length) {
      throw new AppError(
        "One or more selected payment destinations are invalid or inactive",
        400
      );
    }

    for (const dest of dests) {
      if (
        preferredPaymentMethod !== "both" &&
        dest.type !== preferredPaymentMethod
      ) {
        throw new AppError(
          `Destination "${dest.name}" (${dest.type}) does not match preferredPaymentMethod "${preferredPaymentMethod}"`,
          400
        );
      }
      if (dest.countryIso && dest.countryIso !== vendorCountry.iso2) {
        throw new AppError(
          `Destination "${dest.name}" belongs to ${dest.countryIso}, not ${vendorCountry.iso2}`,
          400
        );
      }
    }

    requestedDestinationsSnapshot = dests.map((dest) => ({
      destinationId: dest.id,
      type: dest.type,
      name: dest.name,
      bankName: dest.bankName,
      walletName: dest.walletName,
      countryIso: dest.countryIso,
      countryCode: dest.countryCode,
      countryName: dest.countryName,
    }));
  }

  const selectedBankIds = [
    ...new Set([
      ...(payload.selectedBankAccountId ? [payload.selectedBankAccountId] : []),
      ...parseIdArray(payload.selectedBankAccountIds),
    ]),
  ];

  const selectedWalletIds = [
    ...new Set([
      ...(payload.selectedWalletId ? [payload.selectedWalletId] : []),
      ...parseIdArray(payload.selectedWalletIds),
    ]),
  ];

  const matchedBanks =
    selectedBankIds.length > 0
      ? vendor.bankAccounts.filter((b) => selectedBankIds.includes(b.id))
      : preferredPaymentMethod === "bank" || preferredPaymentMethod === "both"
        ? vendor.bankAccounts
        : [];

  const matchedWallets =
    selectedWalletIds.length > 0
      ? vendor.wallets.filter((w) => selectedWalletIds.includes(w.id))
      : preferredPaymentMethod === "wallet" || preferredPaymentMethod === "both"
        ? vendor.wallets
        : [];

  const created = await prisma.topUpRequest.create({
    data: {
      topUpId: generatePrefixedId("TOP"),
      vendorId,
      requestedAmount,
      preferredPaymentMethod,
      selectedBankAccountId: matchedBanks[0]?.id ?? null,
      selectedBankAccountIds: matchedBanks.map((b) => b.id),
      selectedWalletId: matchedWallets[0]?.id ?? null,
      selectedWalletIds: matchedWallets.map((w) => w.id),
      vendorBankDetails: matchedBanks.map((b) => ({
        bankName: b.bankName,
        accountNumber: b.accountNumber,
        ifscCode: b.ifscCode,
        branchName: b.branchName,
        accountHolderName: b.accountHolderName,
      })),
      vendorWalletDetails: matchedWallets.map((w) => ({
        walletName: w.walletName,
        walletId: w.walletId,
        qrCode: w.qrCode,
      })),
      countryName: vendorCountry.name,
      countryIso: vendorCountry.iso2,
      countryCode: vendorCountry.dialCode,
      requestedDestinationIds: requestedDestIds,
      requestedDestinationsSnapshot:
        requestedDestinationsSnapshot as Prisma.InputJsonValue,
      notes: payload.notes?.trim() || null,
      status: "PENDING_ADMIN_RESPONSE",
    },
  });

  await logAction({
    actor: vendorId,
    actorRole: "vendor",
    action: "TOPUP_REQUEST_CREATED",
    targetType: "TopUpRequest",
    targetId: created.id,
    metadata: {
      topUpId: created.topUpId,
      requestedAmount,
      preferredPaymentMethod,
      requestedDestinationIds: requestedDestIds,
    },
  });

  await Promise.all([
    recordVendorActivity({
      vendorId,
      actorId: vendorId,
      actorRole: "vendor",
      eventType: "TOPUP_REQUESTED",
      summary: `Top-up request ${created.topUpId} submitted for ₹${requestedAmount.toLocaleString("en-IN")}`,
      entityType: "TOP_UP",
      entityId: created.id,
      newValue: { status: created.status, requestedAmount, preferredPaymentMethod },
    }),
    recordFinancialAudit({
      entityType: "TOP_UP",
      entityId: created.id,
      referenceCode: created.topUpId,
      vendorId,
      eventType: "TOPUP_REQUEST_CREATED",
      financialStatus: "REQUESTED",
      requestedAmount,
      paymentMethod: preferredPaymentMethod,
      actorId: vendorId,
      actorRole: "vendor",
      newState: { status: created.status, requestedAmount },
    }),
  ]);

  emitRealtimeEvent({
    event: "topup:updated",
    vendorId,
    payload: {
      action: "created",
      topUpRequestId: created.id,
      topUpId: created.topUpId,
      status: created.status,
    },
  });
  void notifyActiveAdmins({
    category: "payment",
    type: "topup_request_created",
    title: "New Vendor Top-Up Request",
    body: `Vendor requested top-up ${created.topUpId} for ₹${requestedAmount.toLocaleString("en-IN")}.`,
    screen: "/(vendor)/dashboard",
    channelId: "payments",
    data: {
      topUpRequestId: created.id,
      topUpId: created.topUpId,
      vendorId,
      requestedAmount,
    },
  });

  return {
    topUpRequestId: created.id,
    topUpId: created.topUpId,
    requestedAmount: created.requestedAmount,
    preferredPaymentMethod: created.preferredPaymentMethod,
    countryIso: created.countryIso,
    countryCode: created.countryCode,
    countryName: created.countryName,
    requestedDestinationIds: requestedDestIds,
    status: created.status,
    createdAt: created.createdAt,
  };
};

export const getVendorTopUps = async (
  vendorId: string,
  query: { page?: unknown; limit?: unknown; status?: unknown } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    10,
    100
  );

  const where: Prisma.TopUpRequestWhereInput = { vendorId };
  if (typeof query.status === "string" && query.status !== "all") {
    where.status = query.status as TopUpRequestStatus;
  }

  const [rawTopUps, total] = await Promise.all([
    prisma.topUpRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        confirmations: {
          orderBy: { createdAt: "desc" },
          include: { destination: true },
        },
      },
    }),
    prisma.topUpRequest.count({ where }),
  ]);

  const topUps = await enrichTopUpsWithAssignedDestinations(rawTopUps);

  return {
    topUps,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getTopUpById = async (topUpId: string, vendorId?: string) => {
  const topUp = await prisma.topUpRequest.findFirst({
    where: {
      id: topUpId,
      ...(vendorId ? { vendorId } : {}),
    },
    include: {
      vendor: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          mobileNumber: true,
        },
      },
      confirmations: {
        orderBy: { createdAt: "desc" },
        include: { destination: true },
      },
    },
  });

  if (!topUp) {
    throw new AppError("Top-up request not found", 404);
  }
  const [enriched] = await enrichTopUpsWithAssignedDestinations([topUp]);
  return enriched;
};

export const getAllTopUpsAdmin = async (
  query: {
    page?: unknown;
    limit?: unknown;
    status?: unknown;
    vendorId?: unknown;
  } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );

  const where: Prisma.TopUpRequestWhereInput = {};
  if (typeof query.status === "string" && query.status !== "all") {
    where.status = query.status as TopUpRequestStatus;
  }
  if (typeof query.vendorId === "string" && query.vendorId.trim()) {
    where.vendorId = query.vendorId.trim();
  }

  const [rawTopUps, total] = await Promise.all([
    prisma.topUpRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        vendor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            mobileNumber: true,
            countryName: true,
            countryIso: true,
            countryCode: true,
          },
        },
        confirmations: {
          orderBy: { createdAt: "desc" },
          include: { destination: true },
        },
      },
    }),
    prisma.topUpRequest.count({ where }),
  ]);

  const topUps = await enrichTopUpsWithAssignedDestinations(rawTopUps);

  return {
    topUps,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const adminRespondTopUp = async (
  topUpRequestId: string,
  adminId: string,
  payload: {
    selectedDestinationIds?: unknown;
    selectedDestinations?: unknown;
    destinationAllocations?: unknown;
    allocations?: unknown;
    paymentDestinationId?: string;
    destinationId?: string;
    destinationIds?: unknown;
    approvedAmount?: number | string;
    adminMessage?: string;
    adminNotes?: string;
    notes?: string;
  }
) => {
  const topUp = await prisma.topUpRequest.findUnique({
    where: { id: topUpRequestId },
  });
  if (!topUp) {
    throw new AppError("Top-up request not found", 404);
  }
  if (
    topUp.status !== "PENDING_ADMIN_RESPONSE" &&
    topUp.status !== "AWAITING_PAYMENT"
  ) {
    throw new AppError(
      `Cannot respond to top-up request with status ${topUp.status}`,
      400
    );
  }

  const rawAllocations = payload.destinationAllocations ?? payload.allocations;
  const parsedAllocations = Array.isArray(rawAllocations)
    ? (rawAllocations as Array<{ destinationId?: string; amount?: number }>)
    : [];

  let destIds = [
    ...new Set([
      ...parseIdArray(payload.selectedDestinationIds),
      ...parseIdArray(payload.selectedDestinations),
      ...parseIdArray(payload.destinationIds),
      ...(payload.paymentDestinationId ? [payload.paymentDestinationId] : []),
      ...(payload.destinationId ? [payload.destinationId] : []),
      ...parsedAllocations.map((a) => String(a.destinationId || "").trim()).filter(Boolean),
    ]),
  ];

  if (destIds.length === 0) {
    throw new AppError(
      "At least one payment destination ID must be selected",
      400
    );
  }

  const destinations = await prisma.paymentDestination.findMany({
    where: {
      id: { in: destIds },
      isActive: true,
    },
  });
  if (destinations.length !== destIds.length) {
    throw new AppError(
      "One or more selected destinations were not found or are inactive",
      400
    );
  }

  const destMap = new Map(destinations.map((d) => [d.id, d]));
  const approvedAmount = Number(payload.approvedAmount ?? topUp.requestedAmount);
  if (!Number.isFinite(approvedAmount) || approvedAmount <= 0) {
    throw new AppError("approvedAmount must be positive", 400);
  }

  const destinationAllocations: DestinationAllocation[] = [];
  if (parsedAllocations.length > 0) {
    const seen = new Set<string>();
    let splitSum = 0;

    for (const item of parsedAllocations) {
      const destId = String(item.destinationId || "").trim();
      const amount = Number(item.amount);
      if (!destId || seen.has(destId)) {
        throw new AppError("Duplicate or missing destinationId in allocations", 400);
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new AppError("Each split allocation amount must be > 0", 400);
      }
      const dest = destMap.get(destId);
      if (!dest) {
        throw new AppError(`Invalid destination in allocation: ${destId}`, 400);
      }
      seen.add(destId);
      splitSum += amount;
      destinationAllocations.push({
        destinationId: dest.id,
        destinationName: dest.name,
        name: dest.name,
        type: dest.type,
        amount,
        assignedAmount: amount,
        instructions: dest.instructions,
        destination: serializeDestinationSnapshot(dest),
      });
    }

    if (seen.size !== destIds.length) {
      throw new AppError(
        "destinationAllocations must exactly match selected destination IDs",
        400
      );
    }
    if (Math.abs(splitSum - approvedAmount) > 0.01) {
      throw new AppError(
        `Split allocations sum (${splitSum}) must equal approvedAmount (${approvedAmount})`,
        400
      );
    }
    destIds = destinationAllocations.map((a) => a.destinationId);
  }

  const assignedDestinations: SerializedDestinationSnapshot[] = destIds
    .map((id) => destMap.get(id))
    .filter((d): d is NonNullable<typeof d> => Boolean(d))
    .map(serializeDestinationSnapshot);

  const adminMessage =
    payload.adminMessage?.trim() ||
    payload.adminNotes?.trim() ||
    payload.notes?.trim() ||
    null;

  const adminResponse: TopUpAdminResponseJson = {
    selectedDestinations: destIds,
    assignedDestinations,
    destinationAllocations,
    approvedAmount,
    ...(adminMessage ? { adminMessage } : {}),
    respondedBy: adminId,
    respondedAt: new Date().toISOString(),
  };

  const updated = await prisma.topUpRequest.update({
    where: { id: topUpRequestId },
    data: {
      status: "AWAITING_PAYMENT",
      adminResponse: adminResponse as unknown as Prisma.InputJsonValue,
    },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "TOPUP_ADMIN_RESPONDED",
    targetType: "TopUpRequest",
    targetId: updated.id,
    metadata: {
      topUpId: updated.topUpId,
      approvedAmount,
      selectedDestinations: destIds,
      destinationAllocations: destinationAllocations.map(
        ({ destinationId, name, type, amount }) => ({
          destinationId,
          name,
          type,
          amount,
        })
      ),
    },
  });

  await Promise.all([
    recordVendorActivity({
      vendorId: updated.vendorId,
      actorId: adminId,
      actorRole: "super_admin",
      eventType: "TOPUP_ADMIN_RESPONDED",
      summary: `Admin responded to top-up ${updated.topUpId} (approved ₹${approvedAmount.toLocaleString("en-IN")})`,
      entityType: "TOP_UP",
      entityId: updated.id,
      newValue: { status: updated.status, approvedAmount, selectedDestinations: destIds },
    }),
    recordFinancialAudit({
      entityType: "TOP_UP",
      entityId: updated.id,
      referenceCode: updated.topUpId,
      vendorId: updated.vendorId,
      eventType: "TOPUP_ADMIN_RESPONDED",
      financialStatus: "APPROVED",
      requestedAmount: updated.requestedAmount,
      approvedAmount,
      reason: adminMessage,
      actorId: adminId,
      actorRole: "super_admin",
      previousState: { status: topUp.status },
      newState: { status: updated.status, approvedAmount },
    }),
  ]);

  emitRealtimeEvent({
    event: "topup:updated",
    vendorId: updated.vendorId,
    payload: {
      action: "admin_responded",
      topUpRequestId: updated.id,
      topUpId: updated.topUpId,
      status: updated.status,
    },
  });
  void sendNotificationToUser({
    ownerRole: "vendor",
    userId: updated.vendorId,
    category: "admin_response",
    type: "payment_method_assigned",
    title: "Payment Method Assigned for Top-Up",
    body: `Top-Up ${updated.topUpId}: Admin approved ₹${approvedAmount.toLocaleString("en-IN")} and assigned ${destIds.length} payment destination${destIds.length === 1 ? "" : "s"}${adminMessage ? `. Note: ${adminMessage}` : ". Tap to pay & upload proof."}`,
    screen: "/Screens/vendor/topups",
    channelId: "admin_updates",
    priority: "high",
    relatedTransactionId: updated.topUpId,
    idempotencyKey: `topup_assigned:${updated.id}:${updated.updatedAt.getTime()}`,
    data: {
      topUpRequestId: updated.id,
      topUpId: updated.topUpId,
      approvedAmount,
      destinationCount: destIds.length,
      adminMessage,
    },
  });

  return {
    topUpRequestId: updated.id,
    topUpId: updated.topUpId,
    status: updated.status,
    approvedAmount,
    selectedDestinations: destIds,
    assignedDestinations,
    destinationAllocations,
    adminResponse,
  };
};

export const checkTransactionIdAvailable = async (transactionId: string) => {
  const cleanId = transactionId.trim();
  if (!cleanId) {
    throw new AppError("transactionId is required", 400);
  }
  const existing = await prisma.paymentConfirmation.findUnique({
    where: { transactionId: cleanId },
    select: { id: true },
  });
  return {
    isUnique: !existing,
    message: existing
      ? "Transaction ID / UTR has already been submitted"
      : "Transaction ID is available",
  };
};

export const submitPaymentConfirmation = async (
  vendorId: string,
  topUpRequestId: string,
  payload: {
    amountPaid?: number | string;
    paymentDestinationId?: string;
    paymentMethod?: string;
    transactionId?: string;
    transactionDate?: string;
    note?: string;
  },
  file?: { buffer: Buffer; mimetype?: string } | null
) => {
  const topUp = await prisma.topUpRequest.findFirst({
    where: { id: topUpRequestId, vendorId },
    include: { confirmations: true },
  });
  if (!topUp) {
    throw new AppError("Top-up request not found", 404);
  }

  if (!file?.buffer) {
    throw new AppError("Payment proof screenshot or PDF is required", 400);
  }

  const amountPaid = Number(payload.amountPaid);
  if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
    throw new AppError("amountPaid must be greater than zero", 400);
  }

  const paymentDestinationId = payload.paymentDestinationId?.trim();
  if (!paymentDestinationId) {
    throw new AppError("paymentDestinationId is required", 400);
  }

  const transactionId = payload.transactionId?.trim();
  if (!transactionId) {
    throw new AppError("transactionId (UTR / Reference) is required", 400);
  }

  const dupTx = await prisma.paymentConfirmation.findUnique({
    where: { transactionId },
    select: { id: true },
  });
  if (dupTx) {
    throw new AppError("This transactionId has already been submitted", 400);
  }

  const destination = await prisma.paymentDestination.findFirst({
    where: { id: paymentDestinationId, isActive: true },
  });
  if (!destination) {
    throw new AppError("Selected payment destination is invalid or inactive", 400);
  }

  const adminResponse = (topUp.adminResponse ?? {}) as TopUpAdminResponseJson;
  const allocations = adminResponse.destinationAllocations ?? [];
  const isSplit = allocations.length > 0;

  if (isSplit) {
    if (
      topUp.status === "COMPLETED" ||
      topUp.status === "CANCELLED" ||
      topUp.status === "PENDING_ADMIN_RESPONSE"
    ) {
      throw new AppError(
        `Cannot submit payment when top-up status is ${topUp.status}`,
        400
      );
    }
    const matchingAlloc = allocations.find(
      (a) => a.destinationId === paymentDestinationId
    );
    if (!matchingAlloc) {
      throw new AppError(
        "Selected destination is not part of the admin-assigned split",
        400
      );
    }
    const existingForDest = topUp.confirmations.find(
      (c) =>
        c.paymentDestinationId === paymentDestinationId &&
        (c.status === "PAYMENT_SUBMITTED" || c.status === "APPROVED")
    );
    if (existingForDest) {
      throw new AppError(
        "A payment confirmation for this destination is already submitted or approved",
        400
      );
    }
  } else if (
    topUp.status !== "AWAITING_PAYMENT" &&
    topUp.status !== "REJECTED"
  ) {
    throw new AppError(
      `Cannot submit payment confirmation while request status is ${topUp.status}`,
      400
    );
  }

  const uploadedProof = await uploadAssetToCloudinary(
    file.buffer,
    "moffin_vendors/payment_proofs",
    file.mimetype
  );

  const method =
    payload.paymentMethod?.toLowerCase() === "wallet" ||
    payload.paymentMethod?.toLowerCase() === "bank"
      ? (payload.paymentMethod.toLowerCase() as DestinationType)
      : destination.type;

  const created = await runTransaction(async (tx) => {
    if (!isSplit) {
      const claimTopUp = await tx.topUpRequest.updateMany({
        where: {
          id: topUp.id,
          vendorId,
          status: { in: ["AWAITING_PAYMENT", "REJECTED"] },
        },
        data: {
          status: "PAYMENT_SUBMITTED",
        },
      });
      if (claimTopUp.count !== 1) {
        throw new AppError(
          "A payment confirmation has already been submitted for this top-up request",
          409
        );
      }
    } else {
      const activeDupDest = await tx.paymentConfirmation.findFirst({
        where: {
          topUpRequestId: topUp.id,
          paymentDestinationId: destination.id,
          status: { in: ["PAYMENT_SUBMITTED", "APPROVED"] },
        },
        select: { id: true },
      });
      if (activeDupDest) {
        throw new AppError(
          "A payment confirmation for this destination is already submitted or approved",
          409
        );
      }
    }

    const confirmation = await tx.paymentConfirmation.create({
      data: {
        confirmationId: generatePrefixedId("CONF"),
        topUpRequestId: topUp.id,
        vendorId,
        amountPaid,
        paymentDestinationId: destination.id,
        paymentMethod: method,
        transactionId,
        transactionDate: payload.transactionDate
          ? new Date(payload.transactionDate)
          : new Date(),
        paymentProof: uploadedProof.secure_url,
        note: payload.note?.trim() || null,
        status: "PAYMENT_SUBMITTED",
      },
    });

    let nextTopUpStatus: TopUpRequestStatus = "PAYMENT_SUBMITTED";
    if (isSplit) {
      const targetAmount =
        Number(adminResponse.approvedAmount || 0) || topUp.requestedAmount;
      const activeConfirmations = [
        ...topUp.confirmations.filter(
          (c) => c.status === "PAYMENT_SUBMITTED" || c.status === "APPROVED"
        ),
        confirmation,
      ];
      const coveredSum = activeConfirmations.reduce(
        (sum, c) => sum + c.amountPaid,
        0
      );
      const allCovered = allocations.every((alloc) =>
        activeConfirmations.some(
          (c) => c.paymentDestinationId === alloc.destinationId
        )
      );
      nextTopUpStatus =
        allCovered || coveredSum >= targetAmount - 0.01
          ? "PAYMENT_SUBMITTED"
          : "AWAITING_PAYMENT";
    }

    await tx.topUpRequest.update({
      where: { id: topUp.id },
      data: {
        status: nextTopUpStatus,
        paymentConfirmationId: confirmation.id,
      },
    });

    await logAction({
      actor: vendorId,
      actorRole: "vendor",
      action: "PAYMENT_CONFIRMATION_SUBMITTED",
      targetType: "PaymentConfirmation",
      targetId: confirmation.id,
      metadata: {
        confirmationId: confirmation.confirmationId,
        topUpRequestId: topUp.id,
        amountPaid,
        transactionId,
        paymentDestinationId: destination.id,
      },
      db: tx,
    });

    await recordVendorActivity({
      vendorId,
      actorId: vendorId,
      actorRole: "vendor",
      eventType: "TOPUP_PROOF_SUBMITTED",
      summary: `Submitted top-up proof ${confirmation.confirmationId} (₹${amountPaid.toLocaleString("en-IN")}, UTR: ${transactionId})`,
      entityType: "PAYMENT_CONFIRMATION",
      entityId: confirmation.id,
      attachmentUrl: confirmation.paymentProof,
      newValue: { amountPaid, transactionId, status: confirmation.status },
      db: tx,
    });

    await recordFinancialAudit({
      entityType: "TOP_UP",
      entityId: topUp.id,
      referenceCode: topUp.topUpId,
      vendorId,
      eventType: "PAYMENT_CONFIRMATION_SUBMITTED",
      financialStatus: "PROOF_SUBMITTED",
      requestedAmount: topUp.requestedAmount,
      executedAmount: amountPaid,
      paymentMethod: confirmation.paymentMethod,
      transactionReference: transactionId,
      proofUrl: confirmation.paymentProof,
      actorId: vendorId,
      actorRole: "vendor",
      newState: { confirmationId: confirmation.confirmationId, topUpStatus: nextTopUpStatus },
      db: tx,
    });

    return {
      confirmation,
      topUpRequestId: topUp.id,
      topUpId: topUp.topUpId,
      topUpStatus: nextTopUpStatus,
    };
  });

  emitRealtimeEvent({
    event: "confirmation:updated",
    vendorId,
    payload: {
      action: "submitted",
      confirmationId: created.confirmation.id,
      topUpRequestId: created.topUpRequestId,
      status: created.confirmation.status,
    },
  });
  emitRealtimeEvent({
    event: "topup:updated",
    vendorId,
    payload: {
      action: "payment_submitted",
      topUpRequestId: created.topUpRequestId,
      topUpId: created.topUpId,
      status: created.topUpStatus,
    },
  });
  void notifyActiveAdmins({
    category: "payment",
    type: "topup_proof_submitted",
    title: "Top-Up Payment Proof Submitted",
    body: `Confirmation ${created.confirmation.confirmationId} (₹${created.confirmation.amountPaid.toLocaleString("en-IN")}, UTR: ${created.confirmation.transactionId}) is ready for verification.`,
    screen: "/(vendor)/dashboard",
    channelId: "payments",
    data: {
      confirmationId: created.confirmation.id,
      topUpRequestId: created.topUpRequestId,
      topUpId: created.topUpId,
      amountPaid: created.confirmation.amountPaid,
      transactionId: created.confirmation.transactionId,
    },
  });

  return {
    confirmationId: created.confirmation.confirmationId,
    id: created.confirmation.id,
    status: created.confirmation.status,
    amountPaid: created.confirmation.amountPaid,
    transactionId: created.confirmation.transactionId,
    paymentProof: created.confirmation.paymentProof,
  };
};

export const getVendorConfirmations = async (
  vendorId: string,
  query: { page?: unknown; limit?: unknown; status?: unknown } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    10,
    100
  );

  const where: Prisma.PaymentConfirmationWhereInput = { vendorId };
  if (typeof query.status === "string" && query.status !== "all") {
    where.status = query.status as PaymentConfirmationStatus;
  }

  const [confirmations, total] = await Promise.all([
    prisma.paymentConfirmation.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        topUpRequest: true,
        destination: true,
      },
    }),
    prisma.paymentConfirmation.count({ where }),
  ]);

  return {
    confirmations,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getPaymentConfirmationById = async (
  id: string,
  vendorId?: string
) => {
  const confirmation = await prisma.paymentConfirmation.findFirst({
    where: {
      id,
      ...(vendorId ? { vendorId } : {}),
    },
    include: {
      topUpRequest: true,
      destination: true,
      vendor: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          mobileNumber: true,
        },
      },
    },
  });

  if (!confirmation) {
    throw new AppError("Payment confirmation not found", 404);
  }
  return confirmation;
};

export const getAllConfirmationsAdmin = async (
  query: { page?: unknown; limit?: unknown; status?: unknown } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );

  const where: Prisma.PaymentConfirmationWhereInput = {};
  if (typeof query.status === "string" && query.status !== "all") {
    where.status = query.status as PaymentConfirmationStatus;
  }

  const [confirmations, total] = await Promise.all([
    prisma.paymentConfirmation.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        vendor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            mobileNumber: true,
            countryName: true,
            countryIso: true,
            countryCode: true,
          },
        },
        topUpRequest: true,
        destination: true,
      },
    }),
    prisma.paymentConfirmation.count({ where }),
  ]);

  return {
    confirmations,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const adminApprovePayment = async (
  confirmationId: string,
  adminId: string
) => {
  let emittedTopUpRequestId: string | null = null;
  let emittedTopUpStatus: TopUpRequestStatus | null = null;

  const result = await runTransaction(async (tx) => {
    const confirmation = await tx.paymentConfirmation.findUnique({
      where: { id: confirmationId },
      include: { topUpRequest: true },
    });
    if (!confirmation) {
      throw new AppError("Payment confirmation not found", 404);
    }
    if (confirmation.status !== "PAYMENT_SUBMITTED") {
      throw new AppError(
        `Cannot approve confirmation with status ${confirmation.status}`,
        400
      );
    }

    const claim = await tx.paymentConfirmation.updateMany({
      where: {
        id: confirmation.id,
        status: "PAYMENT_SUBMITTED",
      },
      data: {
        status: "APPROVED",
        verifiedBy: adminId,
        verifiedAt: new Date(),
      },
    });
    if (claim.count !== 1) {
      throw new AppError(
        "This payment confirmation has already been processed",
        409
      );
    }

    const updatedConfirmation = await tx.paymentConfirmation.findUniqueOrThrow({
      where: { id: confirmation.id },
    });

    const topUp = confirmation.topUpRequest;
    const adminResponse = (topUp.adminResponse ?? {}) as TopUpAdminResponseJson;
    const isSplit = (adminResponse.destinationAllocations ?? []).length > 0;
    let nextTopUpStatus: TopUpRequestStatus = "COMPLETED";

    if (isSplit) {
      const siblingConfirmations = await tx.paymentConfirmation.findMany({
        where: { topUpRequestId: topUp.id },
      });
      const approvedTotal = siblingConfirmations
        .filter((c) => c.status === "APPROVED")
        .reduce((sum, c) => sum + c.amountPaid, 0);
      const pendingExist = siblingConfirmations.some(
        (c) => c.status === "PAYMENT_SUBMITTED"
      );
      const targetAmount =
        Number(adminResponse.approvedAmount || 0) || topUp.requestedAmount;

      nextTopUpStatus =
        approvedTotal >= targetAmount - 0.01
          ? "COMPLETED"
          : pendingExist
            ? "PAYMENT_SUBMITTED"
            : "AWAITING_PAYMENT";
    }

    await tx.topUpRequest.update({
      where: { id: topUp.id },
      data: { status: nextTopUpStatus },
    });
    emittedTopUpRequestId = topUp.id;
    emittedTopUpStatus = nextTopUpStatus;

    const { wallet, transaction } = await creditWallet({
      vendorId: confirmation.vendorId,
      amount: confirmation.amountPaid,
      transactionType: "CREDIT_TOPUP",
      referenceType: "PaymentConfirmation",
      referenceId: confirmation.id,
      description: `Top-up approved (${confirmation.confirmationId}, UTR: ${confirmation.transactionId})`,
      createdBy: adminId,
      db: tx,
      skipTierRecalc: true,
      suppressNotification: true,
    });

    await moveVendorToEndOfQueue(confirmation.vendorId, tx);

    await recalculateVendorMonthlyTier(confirmation.vendorId, {
      topUpAmount: confirmation.amountPaid,
      reason: `Payment ${confirmation.confirmationId} approved`,
      db: tx,
    });

    const availableBalance = Math.max(0, wallet.balance - wallet.lockedBalance);
    const outboxKeys = await enqueueOutboxNotifications(tx, [
      {
        ownerRole: "vendor",
        userId: confirmation.vendorId,
        category: "payment",
        type: "topup_approved",
        title: "Wallet Top-up Successful",
        body: `Your wallet has been credited with ₹${confirmation.amountPaid.toLocaleString("en-IN")}. Your available balance is now ₹${availableBalance.toLocaleString("en-IN")}.`,
        screen: "/Screens/vendor/topups",
        channelId: "payments",
        priority: "high",
        relatedTransactionId: transaction.transactionNumber,
        idempotencyKey: `topup_approved:${confirmation.id}`,
        data: {
          confirmationId,
          topUpRequestId: emittedTopUpRequestId,
          creditedAmount: confirmation.amountPaid,
          walletBalance: wallet.balance,
          availableBalance,
          transactionNumber: transaction.transactionNumber,
        },
      },
    ]);

    await logAction({
      actor: adminId,
      actorRole: "super_admin",
      action: "PAYMENT_APPROVED_AND_CREDITED",
      targetType: "PaymentConfirmation",
      targetId: confirmation.id,
      metadata: {
        confirmationId: updatedConfirmation.confirmationId,
        creditedAmount: confirmation.amountPaid,
        vendorId: confirmation.vendorId,
        walletBalance: wallet.balance,
        transactionNumber: transaction.transactionNumber,
      },
      db: tx,
    });

    await recordVendorActivity({
      vendorId: confirmation.vendorId,
      actorId: adminId,
      actorRole: "super_admin",
      eventType: "TOPUP_APPROVED_CREDITED",
      summary: `Top-up payment ${updatedConfirmation.confirmationId} approved & wallet credited ₹${confirmation.amountPaid.toLocaleString("en-IN")}`,
      entityType: "PAYMENT_CONFIRMATION",
      entityId: confirmation.id,
      attachmentUrl: confirmation.paymentProof,
      newValue: { status: updatedConfirmation.status, walletBalance: wallet.balance },
      db: tx,
    });

    await recordFinancialAudit({
      entityType: "TOP_UP",
      entityId: topUp.id,
      referenceCode: topUp.topUpId,
      vendorId: confirmation.vendorId,
      eventType: "PAYMENT_APPROVED_AND_CREDITED",
      financialStatus:
        nextTopUpStatus === "COMPLETED" ? "RECONCILIATION_COMPLETE" : "PAYMENT_PROCESSING",
      requestedAmount: topUp.requestedAmount,
      approvedAmount: confirmation.amountPaid,
      executedAmount: confirmation.amountPaid,
      paymentMethod: confirmation.paymentMethod,
      transactionReference: confirmation.transactionId,
      proofUrl: confirmation.paymentProof,
      actorId: adminId,
      actorRole: "super_admin",
      newState: {
        confirmationId: updatedConfirmation.confirmationId,
        topUpStatus: nextTopUpStatus,
        walletBalance: wallet.balance,
      },
      db: tx,
    });

    return {
      status: updatedConfirmation.status,
      creditedAmount: confirmation.amountPaid,
      vendorId: confirmation.vendorId,
      walletBalance: wallet.balance,
      availableBalance,
      transactionNumber: transaction.transactionNumber,
      outboxKeys,
    };
  });

  emitRealtimeEvent({
    event: "confirmation:updated",
    vendorId: result.vendorId,
    payload: {
      action: "approved",
      confirmationId,
      topUpRequestId: emittedTopUpRequestId,
      status: result.status,
    },
  });
  emitRealtimeEvent({
    event: "topup:updated",
    vendorId: result.vendorId,
    payload: {
      action: "approved",
      topUpRequestId: emittedTopUpRequestId,
      status: emittedTopUpStatus,
    },
  });
  emitRealtimeEvent({
    event: "wallet:updated",
    vendorId: result.vendorId,
    payload: {
      action: "topup_credited",
      amount: result.creditedAmount,
      walletBalance: result.walletBalance,
    },
  });
  emitRealtimeEvent({
    event: "tier:updated",
    vendorId: result.vendorId,
    payload: {
      action: "recalculated",
    },
  });
  void flushNotificationOutboxByKeys(result.outboxKeys);

  return result;
};

export const adminRejectPayment = async (
  confirmationId: string,
  adminId: string,
  rejectionReason?: string
) => {
  const reason = rejectionReason?.trim();
  if (!reason) {
    throw new AppError("rejectionReason is required", 400);
  }

  let emittedVendorId: string | null = null;
  let emittedTopUpRequestId: string | null = null;
  let emittedTopUpStatus: TopUpRequestStatus | null = null;

  const result = await runTransaction(async (tx) => {
    const confirmation = await tx.paymentConfirmation.findUnique({
      where: { id: confirmationId },
      include: { topUpRequest: true },
    });
    if (!confirmation) {
      throw new AppError("Payment confirmation not found", 404);
    }
    if (confirmation.status === "APPROVED") {
      throw new AppError("Cannot reject an already approved payment", 400);
    }

    const claim = await tx.paymentConfirmation.updateMany({
      where: {
        id: confirmation.id,
        status: "PAYMENT_SUBMITTED",
      },
      data: {
        status: "REJECTED",
        verifiedBy: adminId,
        verifiedAt: new Date(),
        rejectionReason: reason,
      },
    });
    if (claim.count !== 1) {
      throw new AppError(
        "This payment confirmation has already been processed",
        409
      );
    }

    const updated = await tx.paymentConfirmation.findUniqueOrThrow({
      where: { id: confirmation.id },
    });

    const topUp = confirmation.topUpRequest;
    const adminResponse = (topUp.adminResponse ?? {}) as TopUpAdminResponseJson;
    const isSplit = (adminResponse.destinationAllocations ?? []).length > 0;
    let nextTopUpStatus: TopUpRequestStatus = "REJECTED";

    if (isSplit) {
      const siblings = await tx.paymentConfirmation.findMany({
        where: { topUpRequestId: topUp.id },
      });
      if (siblings.some((c) => c.status === "PAYMENT_SUBMITTED")) {
        nextTopUpStatus = "PAYMENT_SUBMITTED";
      } else {
        nextTopUpStatus = "AWAITING_PAYMENT";
      }
    }

    await tx.topUpRequest.update({
      where: { id: topUp.id },
      data: { status: nextTopUpStatus },
    });
    emittedVendorId = confirmation.vendorId;
    emittedTopUpRequestId = topUp.id;
    emittedTopUpStatus = nextTopUpStatus;

    await logAction({
      actor: adminId,
      actorRole: "super_admin",
      action: "PAYMENT_REJECTED",
      targetType: "PaymentConfirmation",
      targetId: confirmation.id,
      metadata: {
        confirmationId: updated.confirmationId,
        rejectionReason: reason,
      },
      db: tx,
    });

    await recordVendorActivity({
      vendorId: confirmation.vendorId,
      actorId: adminId,
      actorRole: "super_admin",
      eventType: "TOPUP_PAYMENT_REJECTED",
      summary: `Top-up proof ${updated.confirmationId} rejected: ${reason}`,
      entityType: "PAYMENT_CONFIRMATION",
      entityId: confirmation.id,
      attachmentUrl: confirmation.paymentProof,
      newValue: { status: updated.status, rejectionReason: reason },
      db: tx,
    });

    await recordFinancialAudit({
      entityType: "TOP_UP",
      entityId: topUp.id,
      referenceCode: topUp.topUpId,
      vendorId: confirmation.vendorId,
      eventType: "PAYMENT_REJECTED",
      financialStatus: "REJECTED",
      requestedAmount: topUp.requestedAmount,
      executedAmount: confirmation.amountPaid,
      transactionReference: confirmation.transactionId,
      proofUrl: confirmation.paymentProof,
      reason,
      actorId: adminId,
      actorRole: "super_admin",
      newState: { confirmationId: updated.confirmationId, topUpStatus: nextTopUpStatus, reason },
      db: tx,
    });

    return {
      confirmationId: updated.confirmationId,
      status: updated.status,
      rejectionReason: updated.rejectionReason,
    };
  });

  emitRealtimeEvent({
    event: "confirmation:updated",
    vendorId: emittedVendorId,
    payload: {
      action: "rejected",
      confirmationId,
      topUpRequestId: emittedTopUpRequestId,
      status: result.status,
    },
  });
  emitRealtimeEvent({
    event: "topup:updated",
    vendorId: emittedVendorId,
    payload: {
      action: "rejected",
      topUpRequestId: emittedTopUpRequestId,
      status: emittedTopUpStatus,
    },
  });
  if (emittedVendorId) {
    void sendNotificationToUser({
      ownerRole: "vendor",
      userId: emittedVendorId,
      category: "admin_response",
      type: "topup_rejected",
      title: "Top-Up Payment Rejected",
      body: `Confirmation ${result.confirmationId} was rejected by Admin: ${reason}. Re-submit proof or check details.`,
      screen: "/Screens/vendor/topups",
      channelId: "admin_updates",
      priority: "high",
      data: {
        confirmationId,
        topUpRequestId: emittedTopUpRequestId,
        rejectionReason: reason,
      },
      relatedTransactionId: result.confirmationId,
      idempotencyKey: `topup_rejected:${confirmationId}`,
    });
  }

  return result;
};
