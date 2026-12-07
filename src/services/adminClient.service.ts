import type { ClientAccountStatus, Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidUuid } from "../middleware/vendorAdminMiddleware.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { logAction } from "./audit.service.js";
import { sanitizeClientRecord } from "./clientAuth.service.js";
import { sendNotificationToUser } from "./pushNotification.service.js";

const APPROVED_TX_STATUSES = new Set(["APPROVED", "COMPLETED", "PAYMENT_CONFIRMED"]);
const PENDING_TX_STATUSES = new Set([
  "AWAITING_VENDOR_VERIFICATION",
  "AWAITING_PAYMENT",
  "PAYMENT_SUBMITTED",
  "PAYMENT_PENDING",
  "VERIFICATION",
  "ASSIGNED",
  "ALLOCATED",
  "PENDING",
]);
const REJECTED_TX_STATUSES = new Set(["REJECTED", "FAILED", "CANCELLED"]);

export const getAdminClientStats = async () => {
  const grouped = await prisma.clientAccount.groupBy({
    by: ["status", "isActive", "isBlocked", "isVerified"],
    _count: { _all: true },
  });

  let totalClients = 0;
  let activeClients = 0;
  let inactiveClients = 0;
  let blockedClients = 0;
  let verifiedClients = 0;
  let unverifiedClients = 0;

  for (const row of grouped) {
    const cnt = row._count._all;
    totalClients += cnt;
    if (row.isVerified) verifiedClients += cnt;
    else unverifiedClients += cnt;

    if (row.status === "blocked" || row.isBlocked) {
      blockedClients += cnt;
    } else if (row.status === "active" && row.isActive && !row.isBlocked) {
      activeClients += cnt;
    } else if (row.status === "inactive" || !row.isActive) {
      inactiveClients += cnt;
    }
  }

  return {
    totalClients,
    activeClients,
    inactiveClients,
    blockedClients,
    verifiedClients,
    unverifiedClients,
  };
};

export const getAdminClients = async (query: Record<string, unknown> = {}) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );
  const status =
    typeof query.status === "string" ? query.status.toLowerCase().trim() : "";
  const search = typeof query.search === "string" ? query.search.trim() : "";
  const sortBy = typeof query.sortBy === "string" ? query.sortBy : "createdAt";
  const sortOrder =
    typeof query.sortOrder === "string" && query.sortOrder.toLowerCase() === "asc"
      ? "asc"
      : "desc";

  const conditions: Prisma.ClientAccountWhereInput[] = [];

  if (status === "active") {
    conditions.push({ status: "active", isActive: true, isBlocked: false });
  } else if (status === "inactive") {
    conditions.push({
      isBlocked: false,
      OR: [{ status: "inactive" }, { isActive: false }],
    });
  } else if (status === "blocked") {
    conditions.push({ OR: [{ status: "blocked" }, { isBlocked: true }] });
  } else if (status === "verified") {
    conditions.push({ isVerified: true });
  } else if (status === "unverified") {
    conditions.push({ isVerified: false });
  }

  if (search) {
    const searchOr: Prisma.ClientAccountWhereInput[] = [
      { firstName: { contains: search, mode: "insensitive" } },
      { lastName: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { mobile: { contains: search, mode: "insensitive" } },
      { whatsappNumber: { contains: search, mode: "insensitive" } },
      { alternativeMobileNumber: { contains: search, mode: "insensitive" } },
      { platformUrl: { contains: search, mode: "insensitive" } },
      { businessType: { contains: search, mode: "insensitive" } },
    ];
    if (isValidUuid(search)) {
      searchOr.push({ id: search });
    }
    conditions.push({ OR: searchOr });
  }

  const where: Prisma.ClientAccountWhereInput =
    conditions.length > 0 ? { AND: conditions } : {};

  const allowedSortFields = new Set([
    "createdAt",
    "firstName",
    "lastName",
    "email",
    "status",
    "lastLoginAt",
    "balance",
  ]);
  const safeSortField = allowedSortFields.has(sortBy) ? sortBy : "createdAt";

  const [clients, total] = await Promise.all([
    prisma.clientAccount.findMany({
      where,
      orderBy: { [safeSortField]: sortOrder },
      skip,
      take: limit,
      include: {
        _count: {
          select: {
            transactions: true,
            withdrawals: true,
            bankAccounts: true,
            wallets: true,
          },
        },
      },
    }),
    prisma.clientAccount.count({ where }),
  ]);

  return {
    clients: clients.map((c) => sanitizeClientRecord(c)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getAdminClientById = async (clientId: string) => {
  if (!isValidUuid(clientId)) {
    throw new AppError("Invalid client ID format", 400);
  }

  const [client, txGrouped, allTx] = await Promise.all([
    prisma.clientAccount.findUnique({
      where: { id: clientId },
      include: {
        bankAccounts: { orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] },
        wallets: { orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] },
      },
    }),
    prisma.clientTransaction.groupBy({
      by: ["status"],
      where: { clientId },
      _count: { _all: true },
      _sum: {
        requestedAmount: true,
        allocatedAmount: true,
        submittedAmount: true,
        approvedAmount: true,
        commissionAmount: true,
      },
    }),
    prisma.clientTransaction.findMany({
      where: { clientId },
      orderBy: { createdAt: "desc" },
      take: 25,
      include: {
        vendor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            mobileNumber: true,
            currentTier: true,
            currentTierDisplayName: true,
            effectiveCommissionRate: true,
          },
        },
      },
    }),
  ]);

  if (!client) {
    throw new AppError("Client not found", 404);
  }

  let totalApprovedAmount = 0;
  let totalApprovedCount = 0;
  let totalPendingAmount = 0;
  let totalPendingCount = 0;
  let totalRejectedAmount = 0;
  let totalRejectedCount = 0;
  let totalRequestedAmount = 0;
  let totalCommissionGenerated = 0;
  let totalTransactionsCount = 0;

  for (const grp of txGrouped) {
    const cnt = grp._count._all;
    totalTransactionsCount += cnt;
    const reqAmt = Number(grp._sum.requestedAmount || grp._sum.allocatedAmount || 0);
    const appAmt = Number(
      grp._sum.approvedAmount || grp._sum.submittedAmount || grp._sum.allocatedAmount || reqAmt
    );
    const subAmt = Number(grp._sum.submittedAmount || grp._sum.allocatedAmount || reqAmt);
    const commAmt = Number(grp._sum.commissionAmount || 0);

    totalRequestedAmount += reqAmt;
    totalCommissionGenerated += commAmt;

    if (APPROVED_TX_STATUSES.has(grp.status)) {
      totalApprovedAmount += appAmt;
      totalApprovedCount += cnt;
    } else if (PENDING_TX_STATUSES.has(grp.status)) {
      totalPendingAmount += subAmt;
      totalPendingCount += cnt;
    } else if (REJECTED_TX_STATUSES.has(grp.status)) {
      totalRejectedAmount += reqAmt;
      totalRejectedCount += cnt;
    }
  }

  const currentBalance = Number(client.balance) || 0;

  const recentTransactions = allTx.map((t) => {
    const vendorName = t.vendor
      ? `${t.vendor.firstName} ${t.vendor.lastName}`.trim()
      : "Unassigned";
    const vendorTier =
      t.tierAtTransaction ||
      t.vendor?.currentTierDisplayName ||
      t.vendor?.currentTier ||
      "Standard";
    const commRate =
      t.commissionPercentage !== null && t.commissionPercentage !== undefined
        ? Number(t.commissionPercentage)
        : Number(t.vendor?.effectiveCommissionRate ?? 0);
    const commAmt =
      t.commissionAmount !== null && t.commissionAmount !== undefined && t.commissionAmount > 0
        ? Number(t.commissionAmount)
        : Number(
            (
              ((t.approvedAmount || t.requestedAmount || 0) * commRate) /
              100
            ).toFixed(2)
          );

    return {
      id: t.id,
      transactionId: t.transactionId,
      amount: t.requestedAmount || t.allocatedAmount,
      allocatedAmount: t.allocatedAmount,
      submittedAmount: t.submittedAmount,
      approvedAmount: t.approvedAmount,
      paymentMethod: t.paymentMethod,
      status: t.status,
      vendor: {
        id: t.vendorId,
        name: vendorName,
        email: t.vendor?.email ?? "--",
        mobile: t.vendor?.mobileNumber ?? "--",
      },
      tierAtTransaction: vendorTier,
      commissionPercentage: commRate,
      commissionAmount: commAmt,
      paymentDetails: t.paymentDetails,
      externalTransactionId: t.externalTransactionId,
      rejectionReason: t.rejectionReason,
      createdAt: t.createdAt,
      submittedAt: t.submittedAt,
      approvedAt: t.approvedAt,
      rejectedAt: t.rejectedAt,
    };
  });

  return {
    client: sanitizeClientRecord(client),
    financialSummary: {
      currentBalance,
      withdrawableBalance: currentBalance,
      totalRequestedAmount: Number(totalRequestedAmount.toFixed(2)),
      totalTransactionsCount,
      totalApprovedAmount: Number(totalApprovedAmount.toFixed(2)),
      totalApprovedCount,
      totalPendingAmount: Number(totalPendingAmount.toFixed(2)),
      totalPendingCount,
      totalRejectedAmount: Number(totalRejectedAmount.toFixed(2)),
      totalRejectedCount,
      totalCommissionGenerated: Number(totalCommissionGenerated.toFixed(2)),
    },
    recentTransactions,
  };
};

export const updateAdminClientStatus = async (
  clientId: string,
  payload: {
    status?: unknown;
    isActive?: unknown;
    isBlocked?: unknown;
    isVerified?: unknown;
    reason?: unknown;
  },
  actorId: string,
  actorRole: string
) => {
  if (!isValidUuid(clientId)) {
    throw new AppError("Invalid client ID format", 400);
  }

  const client = await prisma.clientAccount.findUnique({
    where: { id: clientId },
  });
  if (!client) {
    throw new AppError("Client not found", 404);
  }

  const oldStatus = {
    status: client.status,
    isActive: client.isActive,
    isBlocked: client.isBlocked,
    isVerified: client.isVerified,
  };

  let nextStatus: ClientAccountStatus = client.status;
  let nextIsActive = client.isActive;
  let nextIsBlocked = client.isBlocked;
  let nextIsVerified = client.isVerified;

  if (payload.status !== undefined) {
    const clean = String(payload.status).toLowerCase().trim();
    if (clean !== "active" && clean !== "inactive" && clean !== "blocked") {
      throw new AppError(
        "Invalid status. Allowed values are 'active', 'inactive', 'blocked'",
        400
      );
    }
    nextStatus = clean;
    if (clean === "active") {
      nextIsActive = true;
      nextIsBlocked = false;
    } else if (clean === "inactive") {
      nextIsActive = false;
      nextIsBlocked = false;
    } else {
      nextIsActive = false;
      nextIsBlocked = true;
    }
  } else {
    if (payload.isBlocked !== undefined) {
      nextIsBlocked = Boolean(payload.isBlocked);
      if (nextIsBlocked) {
        nextStatus = "blocked";
        nextIsActive = false;
      } else if (nextStatus === "blocked") {
        nextStatus = "active";
        nextIsActive = true;
      }
    }
    if (payload.isActive !== undefined && !nextIsBlocked) {
      nextIsActive = Boolean(payload.isActive);
      nextStatus = nextIsActive ? "active" : "inactive";
    }
  }

  if (payload.isVerified !== undefined) {
    nextIsVerified = Boolean(payload.isVerified);
  }

  const updated = await prisma.clientAccount.update({
    where: { id: clientId },
    data: {
      status: nextStatus,
      isActive: nextIsActive,
      isBlocked: nextIsBlocked,
      isVerified: nextIsVerified,
    },
  });

  await logAction({
    actor: actorId,
    actorRole: actorRole === "super_admin" ? "super_admin" : "admin",
    action: "CLIENT_STATUS_UPDATED",
    targetType: "Client",
    targetId: clientId,
    metadata: {
      oldStatus,
      newStatus: {
        status: updated.status,
        isActive: updated.isActive,
        isBlocked: updated.isBlocked,
        isVerified: updated.isVerified,
      },
      reason: typeof payload.reason === "string" ? payload.reason : null,
    },
  });

  emitRealtimeEvent({
    event: "client:updated",
    includeAdmins: true,
    payload: {
      action: "status_updated",
      clientId,
      status: updated.status,
    },
  });

  if (
    oldStatus.status !== updated.status ||
    oldStatus.isActive !== updated.isActive ||
    oldStatus.isBlocked !== updated.isBlocked
  ) {
    const isNowActive =
      updated.status === "active" && updated.isActive && !updated.isBlocked;
    const reasonText =
      typeof payload.reason === "string" && payload.reason.trim()
        ? ` Reason: ${payload.reason.trim()}`
        : "";
    void sendNotificationToUser({
      ownerRole: "client",
      userId: clientId,
      category: "account",
      type: isNowActive ? "client_account_activated" : "client_account_suspended",
      title: isNowActive ? "Account Activated" : "Account Suspended",
      body: isNowActive
        ? "Your Mofinn account has been activated. All payment and withdrawal features are now enabled."
        : `Your Mofinn account has been suspended (${updated.status}).${reasonText} Contact Super Admin support for assistance.`,
      screen: "/client/dashboard",
      channelId: "account_kyc",
      priority: isNowActive ? "default" : "high",
      data: {
        status: updated.status,
        isActive: updated.isActive,
        isBlocked: updated.isBlocked,
      },
    });
  }

  return {
    message: `Client status successfully updated to '${updated.status}'`,
    client: sanitizeClientRecord(updated),
  };
};

export const getAllClientTransactionsAdmin = async (
  query: Record<string, unknown> = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );
  const search = typeof query.search === "string" ? query.search.trim() : "";
  const status =
    typeof query.status === "string" && query.status !== "all"
      ? query.status.trim()
      : "";
  const clientId =
    typeof query.clientId === "string" && isValidUuid(query.clientId)
      ? query.clientId
      : "";
  const vendorId =
    typeof query.vendorId === "string" && isValidUuid(query.vendorId)
      ? query.vendorId
      : "";
  const sortBy = typeof query.sortBy === "string" ? query.sortBy : "createdAt";
  const sortOrder =
    typeof query.sortOrder === "string" && query.sortOrder.toLowerCase() === "asc"
      ? "asc"
      : "desc";

  const allowedSortFields = new Set([
    "createdAt",
    "requestedAmount",
    "approvedAmount",
    "commissionAmount",
    "status",
  ]);
  const safeSortField = allowedSortFields.has(sortBy) ? sortBy : "createdAt";

  const where: Prisma.ClientTransactionWhereInput = {
    ...(status ? { status: status as never } : {}),
    ...(clientId ? { clientId } : {}),
    ...(vendorId ? { vendorId } : {}),
    ...(search
      ? {
          OR: [
            { transactionId: { contains: search, mode: "insensitive" } },
            {
              externalTransactionId: { contains: search, mode: "insensitive" },
            },
            { tierAtTransaction: { contains: search, mode: "insensitive" } },
            { clientReference: { contains: search, mode: "insensitive" } },
            {
              client: {
                OR: [
                  { firstName: { contains: search, mode: "insensitive" } },
                  { lastName: { contains: search, mode: "insensitive" } },
                  { email: { contains: search, mode: "insensitive" } },
                ],
              },
            },
            {
              vendor: {
                OR: [
                  { firstName: { contains: search, mode: "insensitive" } },
                  { lastName: { contains: search, mode: "insensitive" } },
                  { email: { contains: search, mode: "insensitive" } },
                ],
              },
            },
          ],
        }
      : {}),
  };

  const [transactions, total, groupedRows] = await Promise.all([
    prisma.clientTransaction.findMany({
      where,
      orderBy: { [safeSortField]: sortOrder },
      skip,
      take: limit,
      include: {
        client: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            mobile: true,
            platformUrl: true,
            businessType: true,
          },
        },
        vendor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            mobileNumber: true,
            currentTier: true,
            currentTierDisplayName: true,
            effectiveCommissionRate: true,
          },
        },
      },
    }),
    prisma.clientTransaction.count({ where }),
    prisma.clientTransaction.groupBy({
      by: ["status"],
      where,
      _count: { _all: true },
      _sum: {
        requestedAmount: true,
        approvedAmount: true,
        commissionAmount: true,
      },
    }),
  ]);

  let totalRequestedVolume = 0;
  let totalApprovedVolume = 0;
  let totalCommissionDistributed = 0;
  let approvedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;

  for (const row of groupedRows) {
    const cnt = row._count._all;
    totalRequestedVolume += Number(row._sum.requestedAmount ?? 0);
    totalApprovedVolume += Number(row._sum.approvedAmount ?? 0);
    totalCommissionDistributed += Number(row._sum.commissionAmount ?? 0);
    if (APPROVED_TX_STATUSES.has(row.status)) approvedCount += cnt;
    else if (PENDING_TX_STATUSES.has(row.status)) pendingCount += cnt;
    else if (REJECTED_TX_STATUSES.has(row.status)) rejectedCount += cnt;
  }

  return {
    transactions,
    summary: {
      totalRequestedVolume: Number(totalRequestedVolume.toFixed(2)),
      totalApprovedVolume: Number(totalApprovedVolume.toFixed(2)),
      totalCommissionDistributed: Number(totalCommissionDistributed.toFixed(2)),
      approvedCount,
      pendingCount,
      rejectedCount,
    },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getEnrichedAuditLogs = async (
  query: Record<string, unknown> = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    100,
    250
  );
  const actorRole =
    typeof query.actorRole === "string" && query.actorRole !== "all"
      ? query.actorRole.trim()
      : "";
  const search = typeof query.search === "string" ? query.search.trim() : "";

  const where: Prisma.AuditLogWhereInput = {
    ...(actorRole ? { actorRole: actorRole as never } : {}),
    ...(search
      ? {
          OR: [
            { action: { contains: search, mode: "insensitive" } },
            { targetType: { contains: search, mode: "insensitive" } },
            { targetId: { contains: search, mode: "insensitive" } },
            { actor: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [rawLogs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.auditLog.count({ where }),
  ]);

  const adminIds = new Set<string>();
  const vendorIds = new Set<string>();
  const clientIds = new Set<string>();

  for (const log of rawLogs) {
    if (isValidUuid(log.actor)) {
      if (log.actorRole === "super_admin" || log.actorRole === "admin") {
        adminIds.add(log.actor);
      } else if (log.actorRole === "vendor") {
        vendorIds.add(log.actor);
      } else if (log.actorRole === "client") {
        clientIds.add(log.actor);
      }
    }
  }

  const [admins, vendors, clients] = await Promise.all([
    adminIds.size > 0
      ? prisma.adminAccount.findMany({
          where: { id: { in: Array.from(adminIds) } },
          select: { id: true, name: true, email: true, role: true },
        })
      : Promise.resolve([]),
    vendorIds.size > 0
      ? prisma.vendor.findMany({
          where: { id: { in: Array.from(vendorIds) } },
          select: { id: true, firstName: true, lastName: true, email: true },
        })
      : Promise.resolve([]),
    clientIds.size > 0
      ? prisma.clientAccount.findMany({
          where: { id: { in: Array.from(clientIds) } },
          select: { id: true, firstName: true, lastName: true, email: true },
        })
      : Promise.resolve([]),
  ]);

  const adminMap = new Map(admins.map((a) => [a.id, a]));
  const vendorMap = new Map(vendors.map((v) => [v.id, v]));
  const clientMap = new Map(clients.map((c) => [c.id, c]));

  const logs = rawLogs.map((log) => {
    let actorName = "";
    let actorEmail = "";

    if (log.actorRole === "super_admin" || log.actorRole === "admin") {
      const adminDoc = adminMap.get(log.actor);
      actorName = adminDoc?.name || "SuperAdmin";
      actorEmail = adminDoc?.email || "";
    } else if (log.actorRole === "vendor") {
      const vDoc = vendorMap.get(log.actor);
      actorName = vDoc
        ? `${vDoc.firstName} ${vDoc.lastName}`.trim() || "Vendor"
        : "Vendor";
      actorEmail = vDoc?.email || "";
    } else if (log.actorRole === "client") {
      const cDoc = clientMap.get(log.actor);
      actorName = cDoc
        ? `${cDoc.firstName} ${cDoc.lastName}`.trim() || "Client"
        : "Client";
      actorEmail = cDoc?.email || "";
    } else {
      actorName = "System Engine";
    }

    const isFailure =
      log.action.includes("REJECT") || log.action.includes("FAIL");

    return {
      ...log,
      resourceType: log.targetType,
      performedByModel: log.actorRole,
      actorName,
      actorEmail,
      status: isFailure ? "REJECTED" : "SUCCESS",
      details: log.metadata ?? {},
    };
  });

  return {
    logs,
    count: logs.length,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};
