import crypto from "node:crypto";
import type {
  DestinationType,
  Prisma,
  VendorWithdrawalStatus,
} from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import { isValidUuid } from "../middleware/vendorAdminMiddleware.js";
import { runTransaction } from "../utils/dbTransaction.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { logAction } from "./audit.service.js";
import { recordFinancialAudit } from "./financialAudit.service.js";
import {
  enqueueOutboxNotifications,
  flushNotificationOutboxByKeys,
  sendNotificationToUser,
} from "./pushNotification.service.js";

const MIN_CLIENT_WITHDRAWAL_AMOUNT = 25000;

const generateClientWithdrawalId = (prefix = "CWTH"): string => {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase().slice(0, 5);
  return `${prefix}-${ts}-${rand}`;
};

const buildClientWithdrawalWhere = (
  idOrCode: string,
  clientId?: string
): Prisma.ClientWithdrawalWhereInput => ({
  ...(isValidUuid(idOrCode)
    ? { OR: [{ id: idOrCode }, { withdrawalId: idOrCode }] }
    : { withdrawalId: idOrCode }),
  ...(clientId ? { clientId } : {}),
});

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const resolveAdminMap = async (adminIds: string[]) => {
  const validIds = Array.from(new Set(adminIds.filter((id) => isValidUuid(id))));
  if (validIds.length === 0) return new Map<string, { id: string; name: string; email: string }>();
  const admins = await prisma.adminAccount.findMany({
    where: { id: { in: validIds } },
    select: { id: true, name: true, email: true },
  });
  return new Map(admins.map((a) => [a.id, a]));
};

export const calculateClientVendorCommission = async (clientId: string) => {
  const transactions = await prisma.clientTransaction.findMany({
    where: { clientId },
    include: {
      vendor: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          currentTierDisplayName: true,
          effectiveCommissionRate: true,
        },
      },
    },
  });

  let totalVendorCommission = 0;
  let totalApprovedVolume = 0;

  for (const tx of transactions) {
    if (tx.status === "APPROVED" || tx.status === "COMPLETED") {
      const approvedAmt = Number(
        tx.approvedAmount || tx.submittedAmount || tx.requestedAmount || 0
      );
      totalApprovedVolume += approvedAmt;

      const commRate =
        tx.commissionPercentage !== null && tx.commissionPercentage !== undefined
          ? Number(tx.commissionPercentage)
          : Number(tx.vendor?.effectiveCommissionRate ?? 0);

      const commAmt =
        tx.commissionAmount !== null && tx.commissionAmount !== undefined && tx.commissionAmount > 0
          ? Number(tx.commissionAmount)
          : Number(((approvedAmt * commRate) / 100).toFixed(2));

      totalVendorCommission += commAmt;
    }
  }

  return {
    totalVendorCommission: Number(totalVendorCommission.toFixed(2)),
    totalApprovedVolume: Number(totalApprovedVolume.toFixed(2)),
    totalTransactionsCount: transactions.length,
  };
};

export const createClientWithdrawalRequest = async ({
  clientId,
  amount,
  destinationType,
  destinationDetails = {},
  selectedAccountId = null,
  isManualDestination = false,
  notes = "",
  ipAddress = null,
}: {
  clientId: string;
  amount: number | string;
  destinationType: string;
  destinationDetails?: Record<string, unknown>;
  selectedAccountId?: string | null;
  isManualDestination?: boolean;
  notes?: string;
  ipAddress?: string | null;
}) => {
  if (!isValidUuid(clientId)) {
    throw new AppError("Invalid client ID", 400);
  }

  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount < MIN_CLIENT_WITHDRAWAL_AMOUNT) {
    throw new AppError("Minimum withdrawal amount is ₹25,000", 400);
  }

  const normalizedType = String(destinationType || "")
    .toLowerCase()
    .trim();
  if (normalizedType !== "bank" && normalizedType !== "wallet") {
    throw new AppError(
      'Destination type must be either "bank" or "wallet"',
      400
    );
  }
  const destType = normalizedType as DestinationType;

  const client = await prisma.clientAccount.findUnique({
    where: { id: clientId },
  });
  if (!client) {
    throw new AppError("Client account not found", 404);
  }

  if (client.status === "blocked" || client.isBlocked) {
    throw new AppError(
      "Client account is blocked. Withdrawals are disabled.",
      403
    );
  }

  if (!client.isActive || client.status === "inactive") {
    throw new AppError(
      "Client account is inactive. Please contact support.",
      403
    );
  }

  const pendingAggPre = await prisma.clientWithdrawal.aggregate({
    where: {
      clientId,
      status: { in: ["PENDING_ADMIN_PAYMENT", "PAYMENT_SENT_BY_ADMIN"] },
    },
    _sum: { amount: true },
  });
  const pendingReservedPre = Number(pendingAggPre._sum.amount ?? 0);
  const availableBalance = Number(
    Math.max(0, (Number(client.balance) || 0) - pendingReservedPre).toFixed(2)
  );
  if (availableBalance < MIN_CLIENT_WITHDRAWAL_AMOUNT) {
    throw new AppError(
      `Insufficient available balance. Minimum withdrawal amount is ₹25,000 (Your available balance after pending withdrawals is ₹${availableBalance.toLocaleString("en-IN")})`,
      400
    );
  }
  if (availableBalance < numAmount) {
    throw new AppError(
      `Insufficient available balance after pending withdrawals. Available: ₹${availableBalance.toLocaleString("en-IN")}, Requested: ₹${numAmount.toLocaleString("en-IN")}`,
      400
    );
  }

  let resolvedDestination: Prisma.InputJsonObject = {};
  let validSelectedAccountId: string | null = null;

  if (!isManualDestination && selectedAccountId) {
    if (!isValidUuid(selectedAccountId)) {
      throw new AppError("Invalid selected account ID", 400);
    }

    if (destType === "bank") {
      const bank = await prisma.clientBankAccount.findFirst({
        where: { id: selectedAccountId, clientId, isActive: true },
      });
      if (!bank) {
        throw new AppError("Selected bank account not found or inactive", 404);
      }
      validSelectedAccountId = bank.id;
      resolvedDestination = {
        bankName: bank.bankName,
        accountNumber: bank.accountNumber,
        ifscCode: bank.ifscCode,
        accountHolderName: bank.accountHolderName,
        branchName: bank.branchName || "",
      };
    } else {
      const wallet = await prisma.clientPaymentWallet.findFirst({
        where: { id: selectedAccountId, clientId, isActive: true },
      });
      if (!wallet) {
        throw new AppError("Selected wallet not found or inactive", 404);
      }
      validSelectedAccountId = wallet.id;
      resolvedDestination = {
        walletName: wallet.walletName,
        walletId: wallet.walletId,
        qrCode: wallet.qrCode ?? null,
      };
    }
  } else if (destType === "bank") {
    const bankName = String(destinationDetails.bankName ?? "").trim();
    const accountNumber = String(destinationDetails.accountNumber ?? "").trim();
    const ifscCode = String(destinationDetails.ifscCode ?? "")
      .trim()
      .toUpperCase();
    const accountHolderName = String(
      destinationDetails.accountHolderName ?? ""
    ).trim();
    const branchName = String(destinationDetails.branchName ?? "").trim();

    if (!bankName || !accountNumber || !ifscCode || !accountHolderName) {
      throw new AppError(
        "Bank name, account number, IFSC code, and account holder name are required",
        400
      );
    }

    resolvedDestination = {
      bankName,
      accountNumber,
      ifscCode,
      accountHolderName,
      branchName,
    };
  } else {
    const walletName = String(destinationDetails.walletName ?? "").trim();
    const walletId = String(destinationDetails.walletId ?? "").trim();
    const qrCode =
      typeof destinationDetails.qrCode === "string" &&
      destinationDetails.qrCode.trim()
        ? destinationDetails.qrCode.trim()
        : null;

    if (!walletName || !walletId) {
      throw new AppError(
        "Wallet/UPI name and Wallet ID (UPI VPA) are required",
        400
      );
    }

    resolvedDestination = { walletName, walletId, qrCode };
  }

  const withdrawalId = generateClientWithdrawalId("CWTH");

  const { withdrawal, outboxKeys } = await runTransaction(async (tx) => {
    const lockedClient = await tx.clientAccount.update({
      where: { id: clientId },
      data: { updatedAt: new Date() },
    });
    const pendingAgg = await tx.clientWithdrawal.aggregate({
      where: {
        clientId,
        status: { in: ["PENDING_ADMIN_PAYMENT", "PAYMENT_SENT_BY_ADMIN"] },
      },
      _sum: { amount: true },
    });
    const pendingReserved = Number(pendingAgg._sum.amount ?? 0);
    const liveAvailable = Number(
      Math.max(
        0,
        (Number(lockedClient.balance) || 0) - pendingReserved
      ).toFixed(2)
    );
    if (liveAvailable < numAmount) {
      throw new AppError(
        `Insufficient available balance after pending withdrawals. Available: ₹${liveAvailable.toLocaleString("en-IN")}, Requested: ₹${numAmount.toLocaleString("en-IN")}`,
        400
      );
    }

    const created = await tx.clientWithdrawal.create({
      data: {
        withdrawalId,
        clientId,
        amount: numAmount,
        destinationType: destType,
        isManualDestination: Boolean(isManualDestination),
        selectedAccountId: validSelectedAccountId,
        destinationDetails: resolvedDestination,
        notes: notes.trim().slice(0, 500),
        status: "PENDING_ADMIN_PAYMENT",
      },
    });

    const keys = await enqueueOutboxNotifications(tx, [
      {
        ownerRole: "client",
        userId: clientId,
        category: "withdrawal",
        type: "withdrawal_submitted",
        title: "Withdrawal Request Submitted",
        body: `Your withdrawal request ${created.withdrawalId} of ₹${numAmount.toLocaleString("en-IN")} has been submitted and is awaiting admin review.`,
        screen: "/withdrawals",
        channelId: "withdrawals",
        priority: "high",
        relatedTransactionId: created.withdrawalId,
        idempotencyKey: `cwth_submitted:${created.id}`,
        data: { withdrawalId: created.withdrawalId, amount: numAmount },
      },
    ]);

    return { withdrawal: created, outboxKeys: keys };
  });

  await logAction({
    actor: clientId,
    actorRole: "client",
    action: "CLIENT_WITHDRAWAL_REQUESTED",
    targetType: "ClientWithdrawal",
    targetId: withdrawal.id,
    metadata: {
      withdrawalId,
      amount: numAmount,
      destinationType: destType,
      availableBalance,
    },
    ipAddress,
  });

  await recordFinancialAudit({
    entityType: "CLIENT_WITHDRAWAL",
    entityId: withdrawal.id,
    referenceCode: withdrawal.withdrawalId,
    clientId,
    eventType: "CLIENT_WITHDRAWAL_REQUESTED",
    financialStatus: "REQUESTED",
    requestedAmount: numAmount,
    paymentMethod: destType,
    actorId: clientId,
    actorRole: "client",
    newState: { status: withdrawal.status, amount: numAmount },
    ipAddress,
  });

  emitRealtimeEvent({
    event: "withdrawal:updated",
    includeAdmins: true,
    payload: {
      scope: "client",
      action: "created",
      withdrawalId: withdrawal.withdrawalId,
      clientId,
      status: withdrawal.status,
      amount: numAmount,
    },
  });
  void flushNotificationOutboxByKeys(outboxKeys);

  return {
    success: true,
    message:
      "Withdrawal request submitted successfully. Awaiting Admin processing and payment proof.",
    withdrawal,
  };
};

export const getClientWithdrawals = async (
  clientId: string,
  query: Record<string, unknown> = {}
) => {
  if (!isValidUuid(clientId)) {
    throw new AppError("Invalid client ID", 400);
  }

  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );
  const status =
    typeof query.status === "string" && query.status !== "all"
      ? (query.status as VendorWithdrawalStatus)
      : undefined;

  const where: Prisma.ClientWithdrawalWhereInput = {
    clientId,
    ...(status ? { status } : {}),
  };

  const [withdrawals, total, client, groupedStats] = await Promise.all([
    prisma.clientWithdrawal.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.clientWithdrawal.count({ where }),
    prisma.clientAccount.findUnique({
      where: { id: clientId },
      select: { balance: true, firstName: true, lastName: true, email: true },
    }),
    prisma.clientWithdrawal.groupBy({
      by: ["status"],
      where: { clientId },
      _sum: { amount: true },
      _count: true,
    }),
  ]);

  let totalSettledAmount = 0;
  let totalPendingAmount = 0;
  let totalSentAmount = 0;

  for (const row of groupedStats) {
    const sum = Number(row._sum.amount ?? 0);
    if (row.status === "APPROVED") totalSettledAmount = sum;
    else if (row.status === "PENDING_ADMIN_PAYMENT") totalPendingAmount = sum;
    else if (row.status === "PAYMENT_SENT_BY_ADMIN") totalSentAmount = sum;
  }

  const paidByIds = withdrawals
    .map((w) => String(asRecord(w.adminPaymentDetails).paidBy ?? ""))
    .filter(Boolean);
  const adminMap = await resolveAdminMap(paidByIds);

  const enriched = withdrawals.map((w) => {
    const apd = asRecord(w.adminPaymentDetails);
    const paidBy = typeof apd.paidBy === "string" ? adminMap.get(apd.paidBy) : null;
    return {
      ...w,
      paidByAdmin: paidBy ?? null,
    };
  });

  return {
    withdrawals: enriched,
    summary: {
      currentBalance: Number(client?.balance ?? 0),
      totalSettledAmount,
      totalPendingAmount,
      totalSentAmount,
    },
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getClientWithdrawalById = async (
  withdrawalIdOrCode: string,
  clientId?: string | null
) => {
  if (clientId && !isValidUuid(clientId)) {
    throw new AppError("Invalid client ID", 400);
  }

  const withdrawal = await prisma.clientWithdrawal.findFirst({
    where: buildClientWithdrawalWhere(
      withdrawalIdOrCode,
      clientId ?? undefined
    ),
    include: {
      client: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          mobile: true,
          businessType: true,
          balance: true,
        },
      },
    },
  });

  if (!withdrawal) {
    throw new AppError(
      "Client withdrawal request not found or access unauthorized",
      404
    );
  }

  return withdrawal;
};

export const adminGetClientWithdrawals = async (
  query: Record<string, unknown> = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );
  const status =
    typeof query.status === "string" && query.status !== "all"
      ? (query.status as VendorWithdrawalStatus)
      : undefined;
  const search = typeof query.search === "string" ? query.search.trim() : "";

  const where: Prisma.ClientWithdrawalWhereInput = {
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { withdrawalId: { contains: search, mode: "insensitive" } },
            {
              client: {
                OR: [
                  { firstName: { contains: search, mode: "insensitive" } },
                  { lastName: { contains: search, mode: "insensitive" } },
                  { email: { contains: search, mode: "insensitive" } },
                  { mobile: { contains: search, mode: "insensitive" } },
                ],
              },
            },
          ],
        }
      : {}),
  };

  const [withdrawals, total, groupedStats, approvedSettlementRows] =
    await Promise.all([
      prisma.clientWithdrawal.findMany({
        where,
        orderBy: { createdAt: "desc" },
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
              balance: true,
              businessType: true,
            },
          },
        },
      }),
      prisma.clientWithdrawal.count({ where }),
      prisma.clientWithdrawal.groupBy({
        by: ["status"],
        _count: { _all: true },
        _sum: { amount: true },
      }),
      prisma.clientWithdrawal.findMany({
        where: { status: "APPROVED" },
        select: { financialSettlement: true },
      }),
    ]);

  let totalCount = 0;
  let pendingAdminPaymentCount = 0;
  let paymentSentCount = 0;
  let approvedCount = 0;
  let rejectedCount = 0;
  let approvedVolume = 0;
  let pendingVolume = 0;
  let totalAdminCommissionDeducted = 0;

  for (const grp of groupedStats) {
    const cnt = grp._count._all;
    const sumAmt = Number(grp._sum.amount ?? 0);
    totalCount += cnt;
    if (grp.status === "PENDING_ADMIN_PAYMENT") {
      pendingAdminPaymentCount += cnt;
      pendingVolume += sumAmt;
    } else if (grp.status === "PAYMENT_SENT_BY_ADMIN") {
      paymentSentCount += cnt;
    } else if (grp.status === "APPROVED") {
      approvedCount += cnt;
      approvedVolume += sumAmt;
    } else if (grp.status === "REJECTED") {
      rejectedCount += cnt;
    }
  }

  for (const row of approvedSettlementRows) {
    const fs = asRecord(row.financialSettlement);
    totalAdminCommissionDeducted += Number(fs.adminCommissionDeducted ?? 0);
  }

  const paidByIds = withdrawals
    .map((w) => String(asRecord(w.adminPaymentDetails).paidBy ?? ""))
    .filter(Boolean);
  const adminMap = await resolveAdminMap(paidByIds);

  const enriched = withdrawals.map((w) => {
    const apd = asRecord(w.adminPaymentDetails);
    const paidBy = typeof apd.paidBy === "string" ? adminMap.get(apd.paidBy) : null;
    return {
      ...w,
      paidByAdmin: paidBy ?? null,
    };
  });

  return {
    withdrawals: enriched,
    stats: {
      totalCount,
      pendingAdminPaymentCount,
      paymentSentCount,
      approvedCount,
      rejectedCount,
      approvedVolume: Number(approvedVolume.toFixed(2)),
      pendingVolume: Number(pendingVolume.toFixed(2)),
      totalAdminCommissionDeducted: Number(
        totalAdminCommissionDeducted.toFixed(2)
      ),
    },
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const adminGetClientWithdrawalDetails = async (
  withdrawalIdOrCode: string
) => {
  const withdrawal = await prisma.clientWithdrawal.findFirst({
    where: buildClientWithdrawalWhere(withdrawalIdOrCode),
    include: {
      client: {
        include: {
          bankAccounts: true,
          wallets: true,
        },
      },
    },
  });

  if (!withdrawal) {
    throw new AppError("Client withdrawal request not found", 404);
  }

  const clientTransactions = await prisma.clientTransaction.findMany({
    where: { clientId: withdrawal.clientId },
    orderBy: { createdAt: "desc" },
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
  });

  let totalVolume = 0;
  let totalApprovedVolume = 0;
  let totalVendorCommission = 0;

  const transactionHistory = clientTransactions.map((tx) => {
    const reqAmt = Number(tx.requestedAmount || tx.allocatedAmount || 0);
    const approvedAmt = Number(
      tx.approvedAmount || tx.submittedAmount || tx.requestedAmount || 0
    );
    const commRate =
      tx.commissionPercentage !== null && tx.commissionPercentage !== undefined
        ? Number(tx.commissionPercentage)
        : Number(tx.vendor?.effectiveCommissionRate ?? 0);
    const commAmt =
      tx.commissionAmount !== null && tx.commissionAmount !== undefined && tx.commissionAmount > 0
        ? Number(tx.commissionAmount)
        : Number(((approvedAmt * commRate) / 100).toFixed(2));

    totalVolume += reqAmt;
    if (tx.status === "APPROVED" || tx.status === "COMPLETED") {
      totalApprovedVolume += approvedAmt;
      totalVendorCommission += commAmt;
    }

    const vendorName = tx.vendor
      ? `${tx.vendor.firstName} ${tx.vendor.lastName}`.trim()
      : "Unassigned";

    return {
      transactionId: tx.transactionId,
      amount: reqAmt,
      approvedAmount: approvedAmt,
      paymentMethod: tx.paymentMethod,
      status: tx.status,
      vendor: {
        id: tx.vendorId,
        name: vendorName,
        email: tx.vendor?.email ?? "--",
      },
      vendorTier:
        tx.tierAtTransaction ||
        tx.vendor?.currentTierDisplayName ||
        tx.vendor?.currentTier ||
        "Standard",
      commissionRate: commRate,
      commissionAmount: commAmt,
      externalTransactionId: tx.externalTransactionId ?? "--",
      createdAt: tx.createdAt,
      approvedAt: tx.approvedAt,
    };
  });

  const { passwordHash: _pw, ...safeClient } = withdrawal.client;

  return {
    withdrawal: {
      ...withdrawal,
      client: safeClient,
    },
    client: safeClient,
    clientFinancials: {
      currentBalance: Number(withdrawal.client.balance ?? 0),
      totalVolume: Number(totalVolume.toFixed(2)),
      totalApprovedVolume: Number(totalApprovedVolume.toFixed(2)),
      totalVendorCommission: Number(totalVendorCommission.toFixed(2)),
      totalTransactionsCount: clientTransactions.length,
    },
    transactionHistory,
  };
};

export const adminSendClientWithdrawalPayment = async ({
  withdrawalId,
  adminId,
  adminCommission,
  adminCommissionPercentage,
  vendorCommissionDeducted,
  transactionId,
  paymentProof = null,
  adminNotes = "",
  ipAddress = null,
}: {
  withdrawalId: string;
  adminId: string;
  adminCommission?: number;
  adminCommissionPercentage?: number;
  vendorCommissionDeducted?: number;
  transactionId: string;
  paymentProof?: string | null;
  adminNotes?: string;
  ipAddress?: string | null;
}) => {
  if (!transactionId || !transactionId.trim()) {
    throw new AppError("Bank Reference / UTR Transaction ID is required", 400);
  }

  const withdrawal = await prisma.clientWithdrawal.findFirst({
    where: buildClientWithdrawalWhere(withdrawalId),
    include: {
      client: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          mobile: true,
          balance: true,
        },
      },
    },
  });

  if (!withdrawal) {
    throw new AppError("Client withdrawal request not found", 404);
  }
  if (withdrawal.status === "APPROVED") {
    throw new AppError("This withdrawal has already been approved and settled", 400);
  }
  if (withdrawal.status === "REJECTED") {
    throw new AppError("This withdrawal was rejected and cannot be processed", 400);
  }

  const requestedAmount = Number(withdrawal.amount);

  let vendorComm = 0;
  if (
    vendorCommissionDeducted !== undefined &&
    Number.isFinite(Number(vendorCommissionDeducted))
  ) {
    vendorComm = Number(vendorCommissionDeducted);
  } else {
    const vSummary = await calculateClientVendorCommission(withdrawal.clientId);
    vendorComm = vSummary.totalVendorCommission;
  }
  vendorComm = Math.max(0, Number(vendorComm.toFixed(2)));

  let numAdminPercent =
    adminCommissionPercentage !== undefined &&
    Number.isFinite(Number(adminCommissionPercentage))
      ? Math.max(0, Number(adminCommissionPercentage))
      : 0;

  let numAdminCommission =
    adminCommission !== undefined && Number.isFinite(Number(adminCommission))
      ? Math.max(0, Number(adminCommission))
      : 0;

  if (numAdminPercent > 0 && numAdminCommission === 0) {
    numAdminCommission = Number(
      ((requestedAmount * numAdminPercent) / 100).toFixed(2)
    );
  } else if (
    numAdminCommission > 0 &&
    numAdminPercent === 0 &&
    requestedAmount > 0
  ) {
    numAdminPercent = Number(
      ((numAdminCommission / requestedAmount) * 100).toFixed(2)
    );
  }

  const totalDeductions = Number((vendorComm + numAdminCommission).toFixed(2));
  if (totalDeductions >= requestedAmount) {
    throw new AppError(
      `Total deductions (Vendor Comm: ₹${vendorComm.toLocaleString("en-IN")} + Admin Comm: ₹${numAdminCommission.toLocaleString("en-IN")} = ₹${totalDeductions.toLocaleString("en-IN")}) cannot exceed or equal requested withdrawal amount (₹${requestedAmount.toLocaleString("en-IN")})`,
      400
    );
  }

  const paidAmount = Number(
    (requestedAmount - vendorComm - numAdminCommission).toFixed(2)
  );
  const prevDetails = asRecord(withdrawal.adminPaymentDetails);

  const adminPaymentDetails: Prisma.InputJsonObject = {
    requestedAmount,
    adminCommissionPercentage: numAdminPercent,
    adminCommission: numAdminCommission,
    totalVendorCommissionDeducted: vendorComm,
    paidAmount,
    transactionId: transactionId.trim(),
    paymentProof:
      paymentProof ??
      (typeof prevDetails.paymentProof === "string"
        ? prevDetails.paymentProof
        : null),
    adminNotes: adminNotes.trim(),
    paidAt: new Date().toISOString(),
    paidBy: adminId,
  };

  const updated = await prisma.clientWithdrawal.update({
    where: { id: withdrawal.id },
    data: {
      adminPaymentDetails,
      status: "PAYMENT_SENT_BY_ADMIN",
    },
    include: {
      client: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          mobile: true,
          balance: true,
        },
      },
    },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "ADMIN_CLIENT_WITHDRAWAL_PAYMENT_SENT",
    targetType: "ClientWithdrawal",
    targetId: withdrawal.id,
    metadata: {
      withdrawalId: withdrawal.withdrawalId,
      clientId: withdrawal.clientId,
      requestedAmount,
      adminCommissionPercentage: numAdminPercent,
      adminCommission: numAdminCommission,
      totalVendorCommissionDeducted: vendorComm,
      paidAmount,
      transactionId: transactionId.trim(),
    },
    ipAddress,
  });

  await recordFinancialAudit({
    entityType: "CLIENT_WITHDRAWAL",
    entityId: withdrawal.id,
    referenceCode: withdrawal.withdrawalId,
    clientId: withdrawal.clientId,
    eventType: "ADMIN_CLIENT_WITHDRAWAL_PAYMENT_SENT",
    financialStatus: "PAYMENT_SENT",
    requestedAmount,
    approvedAmount: paidAmount,
    executedAmount: paidAmount,
    paymentMethod: withdrawal.destinationType,
    transactionReference: transactionId.trim(),
    actorId: adminId,
    actorRole: "super_admin",
    previousState: { status: withdrawal.status },
    newState: { status: updated.status, paidAmount, transactionId: transactionId.trim() },
    ipAddress,
  });

  emitRealtimeEvent({
    event: "withdrawal:updated",
    includeAdmins: true,
    payload: {
      scope: "client",
      action: "payment_sent",
      withdrawalId: updated.withdrawalId,
      clientId: updated.clientId,
      status: updated.status,
    },
  });
  void sendNotificationToUser({
    ownerRole: "client",
    userId: updated.clientId,
    category: "withdrawal",
    type: "withdrawal_approved",
    title: "Withdrawal Approved",
    body: `Your withdrawal request of ₹${updated.amount.toLocaleString("en-IN")} has been approved by the admin.`,
    screen: "/withdrawals",
    channelId: "withdrawals",
    priority: "high",
    relatedTransactionId: updated.withdrawalId,
    idempotencyKey: `cwth_approved:${updated.id}`,
    data: {
      withdrawalId: updated.withdrawalId,
      amount: updated.amount,
      transactionId: transactionId.trim(),
    },
  });
  void sendNotificationToUser({
    ownerRole: "client",
    userId: updated.clientId,
    category: "withdrawal",
    type: "withdrawal_processing",
    title: "Withdrawal Processing",
    body: `Your withdrawal ${updated.withdrawalId} of ₹${updated.amount.toLocaleString("en-IN")} is being processed (UTR: ${transactionId.trim()}). Confirm receipt once payout arrives.`,
    screen: "/withdrawals",
    channelId: "withdrawals",
    priority: "high",
    relatedTransactionId: updated.withdrawalId,
    idempotencyKey: `cwth_processing:${updated.id}`,
    data: {
      withdrawalId: updated.withdrawalId,
      amount: updated.amount,
      transactionId: transactionId.trim(),
    },
  });

  return {
    success: true,
    message:
      "Payment proof, admin commission deduction, and UTR submitted. Sent to Client for confirmation & receipt generation.",
    withdrawal: updated,
  };
};

export const clientApproveWithdrawal = async (
  withdrawalIdOrCode: string,
  clientId: string,
  ipAddress: string | null = null
) => {
  if (!isValidUuid(clientId)) {
    throw new AppError("Invalid client ID", 400);
  }

  const result = await runTransaction(async (tx) => {
    const withdrawal = await tx.clientWithdrawal.findFirst({
      where: buildClientWithdrawalWhere(withdrawalIdOrCode, clientId),
    });

    if (!withdrawal) {
      throw new AppError(
        "Client withdrawal request not found or unauthorized",
        404
      );
    }
    if (withdrawal.status === "APPROVED") {
      throw new AppError(
        "This withdrawal has already been approved and settled",
        400
      );
    }
    if (withdrawal.status === "REJECTED") {
      throw new AppError(
        "This withdrawal was rejected and cannot be approved",
        400
      );
    }
    if (withdrawal.status !== "PAYMENT_SENT_BY_ADMIN") {
      throw new AppError(
        `Cannot approve withdrawal with status "${withdrawal.status}". Admin must process and submit payment proof first.`,
        400
      );
    }

    const requestedAmount = Number(withdrawal.amount);
    const client = await tx.clientAccount.findUnique({
      where: { id: clientId },
    });
    if (!client) {
      throw new AppError("Client account record not found", 404);
    }

    const settledAt = new Date();
    const claim = await tx.clientWithdrawal.updateMany({
      where: {
        id: withdrawal.id,
        clientId,
        status: "PAYMENT_SENT_BY_ADMIN",
      },
      data: {
        status: "APPROVED",
        clientConfirmation: {
          isApproved: true,
          confirmedAt: settledAt.toISOString(),
          rejectionReason: null,
        },
      },
    });
    if (claim.count !== 1) {
      throw new AppError("This withdrawal has already been processed", 409);
    }

    const balanceBefore = Number(client.balance) || 0;
    const debitedClient = await tx.clientAccount.updateMany({
      where: {
        id: clientId,
        balance: { gte: requestedAmount },
      },
      data: {
        balance: { decrement: requestedAmount },
      },
    });
    if (debitedClient.count !== 1) {
      throw new AppError(
        `Insufficient platform balance during settlement. Required: ₹${requestedAmount}, Available: ₹${balanceBefore}`,
        400
      );
    }

    const updatedClient = await tx.clientAccount.findUniqueOrThrow({
      where: { id: clientId },
    });

    const apd = asRecord(withdrawal.adminPaymentDetails);
    let totalVendorComm: number;
    if (apd.totalVendorCommissionDeducted !== undefined) {
      totalVendorComm = Number(apd.totalVendorCommissionDeducted);
    } else {
      const vSummary = await calculateClientVendorCommission(clientId);
      totalVendorComm = vSummary.totalVendorCommission;
    }

    const adminComm = Number(apd.adminCommission ?? 0);
    const adminCommPercent = Number(apd.adminCommissionPercentage ?? 0);
    const totalCombinedComm = Number(
      (totalVendorComm + adminComm).toFixed(2)
    );
    const netAmountReceived = Number(
      apd.paidAmount !== undefined
        ? apd.paidAmount
        : requestedAmount - totalCombinedComm
    );

    const updatedWithdrawal = await tx.clientWithdrawal.update({
      where: { id: withdrawal.id },
      data: {
        financialSettlement: {
          balanceBefore,
          balanceAfter: updatedClient.balance,
          requestedAmount,
          adminCommissionPercentage: adminCommPercent,
          adminCommissionDeducted: adminComm,
          totalVendorCommissionAtTime: totalVendorComm,
          totalCombinedCommission: totalCombinedComm,
          netAmountReceived,
          settledAt: settledAt.toISOString(),
        },
      },
    });

    await logAction({
      actor: clientId,
      actorRole: "client",
      action: "CLIENT_WITHDRAWAL_APPROVED_AND_SETTLED",
      targetType: "ClientWithdrawal",
      targetId: withdrawal.id,
      metadata: {
        withdrawalId: withdrawal.withdrawalId,
        requestedAmount,
        adminCommission: adminComm,
        totalVendorCommission: totalVendorComm,
        totalCombinedCommission: totalCombinedComm,
        netAmountReceived,
        newClientBalance: updatedClient.balance,
        utr: apd.transactionId ?? null,
      },
      ipAddress,
      db: tx,
    });

    await recordFinancialAudit({
      entityType: "CLIENT_WITHDRAWAL",
      entityId: withdrawal.id,
      referenceCode: withdrawal.withdrawalId,
      clientId,
      eventType: "CLIENT_WITHDRAWAL_APPROVED_AND_SETTLED",
      financialStatus: "RECONCILIATION_COMPLETE",
      requestedAmount,
      executedAmount: netAmountReceived,
      transactionReference:
        typeof apd.transactionId === "string" ? apd.transactionId : null,
      actorId: clientId,
      actorRole: "client",
      newState: { status: "COMPLETED", newClientBalance: updatedClient.balance },
      ipAddress,
      db: tx,
    });

    const outboxKeys = await enqueueOutboxNotifications(tx, [
      {
        ownerRole: "client",
        userId: clientId,
        category: "withdrawal",
        type: "withdrawal_completed",
        title: "Withdrawal Completed",
        body: `Your withdrawal ${withdrawal.withdrawalId} of ₹${requestedAmount.toLocaleString("en-IN")} has been completed and settled.`,
        screen: "/withdrawals",
        channelId: "withdrawals",
        priority: "high",
        relatedTransactionId: withdrawal.withdrawalId,
        idempotencyKey: `cwth_completed:${withdrawal.id}`,
        data: {
          withdrawalId: withdrawal.withdrawalId,
          amount: requestedAmount,
          balanceAfter: updatedClient.balance,
        },
      },
      {
        ownerRole: "client",
        userId: clientId,
        category: "wallet",
        type: "wallet_debited",
        title: "Amount Debited",
        body: `₹${requestedAmount.toLocaleString("en-IN")} has been debited from your wallet. Available balance: ₹${updatedClient.balance.toLocaleString("en-IN")}. Ref: ${withdrawal.withdrawalId}.`,
        screen: "/transactions",
        channelId: "payments",
        priority: "high",
        relatedTransactionId: withdrawal.withdrawalId,
        idempotencyKey: `cwth_debit:${withdrawal.id}`,
        data: {
          amount: requestedAmount,
          balance: updatedClient.balance,
          withdrawalId: withdrawal.withdrawalId,
        },
      },
    ]);

    return {
      success: true,
      message:
        "Withdrawal confirmed successfully! Payment received and receipt generated.",
      outboxKeys,
      data: {
        receipt: {
          receiptNumber: `REC-${withdrawal.withdrawalId}`,
          withdrawalId: withdrawal.withdrawalId,
          clientId: updatedClient.id,
          clientName: `${updatedClient.firstName} ${updatedClient.lastName}`.trim(),
          clientEmail: updatedClient.email,
          requestedAmount,
          adminCommissionDeducted: adminComm,
          totalVendorCommission: totalVendorComm,
          totalCombinedCommission: totalCombinedComm,
          netAmountReceived,
          destinationType: withdrawal.destinationType,
          destinationDetails: withdrawal.destinationDetails,
          transactionId: apd.transactionId ?? null,
          paymentProof: apd.paymentProof ?? null,
          status: updatedWithdrawal.status,
          settledAt,
          balanceAfter: updatedClient.balance,
        },
        withdrawal: updatedWithdrawal,
      },
    };
  });

  emitRealtimeEvent({
    event: "withdrawal:updated",
    includeAdmins: true,
    payload: {
      scope: "client",
      action: "approved",
      withdrawalId: result.data.receipt.withdrawalId,
      clientId,
      status: result.data.withdrawal.status,
    },
  });
  emitRealtimeEvent({
    event: "client:updated",
    includeAdmins: true,
    payload: {
      action: "withdrawal_settled",
      clientId,
    },
  });
  void flushNotificationOutboxByKeys(result.outboxKeys);

  return {
    success: result.success,
    message: result.message,
    data: result.data,
  };
};

export const clientRejectWithdrawal = async (
  withdrawalIdOrCode: string,
  clientId: string,
  rejectionReason: string | null = null,
  ipAddress: string | null = null
) => {
  if (!isValidUuid(clientId)) {
    throw new AppError("Invalid client ID", 400);
  }

  const withdrawal = await prisma.clientWithdrawal.findFirst({
    where: buildClientWithdrawalWhere(withdrawalIdOrCode, clientId),
  });

  if (!withdrawal) {
    throw new AppError(
      "Client withdrawal request not found or unauthorized",
      404
    );
  }
  if (withdrawal.status === "APPROVED") {
    throw new AppError(
      "This withdrawal has already been approved and settled; it cannot be rejected",
      400
    );
  }
  if (withdrawal.status === "REJECTED") {
    throw new AppError(
      "This withdrawal has already been marked as rejected",
      400
    );
  }

  const reason =
    (rejectionReason ?? "").trim() ||
    "Payment not received in specified destination bank / wallet";

  const rejectClaim = await prisma.clientWithdrawal.updateMany({
    where: {
      id: withdrawal.id,
      clientId,
      status: { notIn: ["APPROVED", "REJECTED"] },
    },
    data: {
      status: "REJECTED",
      clientConfirmation: {
        isApproved: false,
        confirmedAt: new Date().toISOString(),
        rejectionReason: reason,
      },
    },
  });
  if (rejectClaim.count !== 1) {
    throw new AppError("This withdrawal has already been processed", 409);
  }
  const updated = await prisma.clientWithdrawal.findUniqueOrThrow({
    where: { id: withdrawal.id },
  });

  await logAction({
    actor: clientId,
    actorRole: "client",
    action: "CLIENT_WITHDRAWAL_REJECTED",
    targetType: "ClientWithdrawal",
    targetId: withdrawal.id,
    metadata: {
      withdrawalId: withdrawal.withdrawalId,
      amount: withdrawal.amount,
      rejectionReason: reason,
    },
    ipAddress,
  });

  await recordFinancialAudit({
    entityType: "CLIENT_WITHDRAWAL",
    entityId: withdrawal.id,
    referenceCode: withdrawal.withdrawalId,
    clientId,
    eventType: "CLIENT_WITHDRAWAL_REJECTED",
    financialStatus: "CONFIRMATION_DISPUTED",
    requestedAmount: withdrawal.amount,
    reason,
    actorId: clientId,
    actorRole: "client",
    previousState: { status: withdrawal.status },
    newState: { status: updated.status, rejectionReason: reason },
    ipAddress,
  });

  emitRealtimeEvent({
    event: "withdrawal:updated",
    includeAdmins: true,
    payload: {
      scope: "client",
      action: "rejected",
      withdrawalId: updated.withdrawalId,
      clientId,
      status: updated.status,
    },
  });
  void sendNotificationToUser({
    ownerRole: "client",
    userId: clientId,
    category: "withdrawal",
    type: "withdrawal_failed",
    title: "Withdrawal Failed",
    body: `Your withdrawal ${updated.withdrawalId} of ₹${updated.amount.toLocaleString("en-IN")} was marked failed/rejected. Reason: ${reason}.`,
    screen: "/withdrawals",
    channelId: "withdrawals",
    priority: "high",
    relatedTransactionId: updated.withdrawalId,
    idempotencyKey: `cwth_failed:${updated.id}`,
    data: { withdrawalId: updated.withdrawalId, amount: updated.amount, rejectionReason: reason },
  });

  return {
    success: true,
    message:
      "Withdrawal marked as rejected. No platform balance was deducted.",
    withdrawal: updated,
  };
};

export const adminGetProfitAnalytics = async (
  query: Record<string, unknown> = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );
  const search = typeof query.search === "string" ? query.search.trim().toLowerCase() : "";
  const clientId =
    typeof query.clientId === "string" && isValidUuid(query.clientId)
      ? query.clientId
      : undefined;
  const status =
    typeof query.status === "string" && query.status !== "all"
      ? (query.status as VendorWithdrawalStatus)
      : undefined;

  const allWithdrawals = await prisma.clientWithdrawal.findMany({
    where: clientId ? { clientId } : undefined,
    orderBy: { createdAt: "desc" },
    include: {
      client: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          mobile: true,
          status: true,
        },
      },
    },
  });

  let totalRealizedProfit = 0;
  let totalPendingProfit = 0;
  let totalSettledVolume = 0;
  let totalVendorCommissionDeducted = 0;
  let totalCombinedCommission = 0;
  let totalNetPaidToClients = 0;
  let totalSettledCount = 0;
  let totalPendingCount = 0;

  const clientProfitMap = new Map<
    string,
    {
      clientId: string;
      clientName: string;
      clientEmail: string;
      clientPhone: string;
      totalRealizedProfit: number;
      totalPendingProfit: number;
      totalProfit: number;
      totalVolume: number;
      totalVendorCommission: number;
      totalCombinedCommission: number;
      totalNetPaid: number;
      settledCount: number;
      pendingCount: number;
      totalCount: number;
      lastSettlementDate: string | null;
    }
  >();

  for (const w of allWithdrawals) {
    const cId = w.clientId;
    const clientName =
      `${w.client?.firstName ?? ""} ${w.client?.lastName ?? ""}`.trim() ||
      "Client";
    const clientEmail = w.client?.email ?? "";
    const clientPhone = w.client?.mobile ?? "";

    const fs = asRecord(w.financialSettlement);
    const apd = asRecord(w.adminPaymentDetails);

    const adminComm = Number(
      fs.adminCommissionDeducted ?? apd.adminCommission ?? 0
    );
    const vendorComm = Number(
      fs.totalVendorCommissionAtTime ?? apd.totalVendorCommissionDeducted ?? 0
    );
    const combinedComm = Number(
      fs.totalCombinedCommission ?? adminComm + vendorComm
    );
    const reqAmount = Number(fs.requestedAmount ?? w.amount ?? 0);
    const netPaid = Number(
      fs.netAmountReceived ?? apd.paidAmount ?? reqAmount - combinedComm
    );

    if (w.status === "APPROVED") {
      totalRealizedProfit += adminComm;
      totalSettledVolume += reqAmount;
      totalVendorCommissionDeducted += vendorComm;
      totalCombinedCommission += combinedComm;
      totalNetPaidToClients += netPaid;
      totalSettledCount += 1;
    } else if (w.status === "PAYMENT_SENT_BY_ADMIN") {
      totalPendingProfit += adminComm;
      totalPendingCount += 1;
    }

    if (w.status === "APPROVED" || w.status === "PAYMENT_SENT_BY_ADMIN") {
      if (!clientProfitMap.has(cId)) {
        clientProfitMap.set(cId, {
          clientId: cId,
          clientName,
          clientEmail,
          clientPhone,
          totalRealizedProfit: 0,
          totalPendingProfit: 0,
          totalProfit: 0,
          totalVolume: 0,
          totalVendorCommission: 0,
          totalCombinedCommission: 0,
          totalNetPaid: 0,
          settledCount: 0,
          pendingCount: 0,
          totalCount: 0,
          lastSettlementDate: null,
        });
      }

      const stat = clientProfitMap.get(cId)!;
      if (w.status === "APPROVED") {
        stat.totalRealizedProfit += adminComm;
        stat.settledCount += 1;
      } else {
        stat.totalPendingProfit += adminComm;
        stat.pendingCount += 1;
      }
      stat.totalProfit += adminComm;
      stat.totalVolume += reqAmount;
      stat.totalVendorCommission += vendorComm;
      stat.totalCombinedCommission += combinedComm;
      stat.totalNetPaid += netPaid;
      stat.totalCount += 1;

      const candidateDate = String(
        fs.settledAt ?? apd.paidAt ?? w.createdAt.toISOString()
      );
      if (
        !stat.lastSettlementDate ||
        new Date(candidateDate) > new Date(stat.lastSettlementDate)
      ) {
        stat.lastSettlementDate = candidateDate;
      }
    }
  }

  const clientBreakdown = Array.from(clientProfitMap.values())
    .map((c) => ({
      ...c,
      totalRealizedProfit: Number(c.totalRealizedProfit.toFixed(2)),
      totalPendingProfit: Number(c.totalPendingProfit.toFixed(2)),
      totalProfit: Number(c.totalProfit.toFixed(2)),
      totalVolume: Number(c.totalVolume.toFixed(2)),
      totalVendorCommission: Number(c.totalVendorCommission.toFixed(2)),
      totalCombinedCommission: Number(c.totalCombinedCommission.toFixed(2)),
      totalNetPaid: Number(c.totalNetPaid.toFixed(2)),
      avgProfitMargin:
        c.totalVolume > 0
          ? Number(((c.totalProfit / c.totalVolume) * 100).toFixed(2))
          : 0,
    }))
    .sort((a, b) => b.totalProfit - a.totalProfit);

  const avgProfitMargin =
    totalSettledVolume > 0
      ? Number(((totalRealizedProfit / totalSettledVolume) * 100).toFixed(2))
      : 0;

  let filteredLedger = allWithdrawals.filter((w) => {
    const fs = asRecord(w.financialSettlement);
    const apd = asRecord(w.adminPaymentDetails);
    const hasProfit =
      Number(fs.adminCommissionDeducted ?? 0) > 0 ||
      Number(apd.adminCommission ?? 0) > 0 ||
      w.status === "APPROVED" ||
      w.status === "PAYMENT_SENT_BY_ADMIN";

    if (status) {
      return w.status === status;
    }
    return hasProfit;
  });

  if (search) {
    filteredLedger = filteredLedger.filter((w) => {
      const clientName =
        `${w.client?.firstName ?? ""} ${w.client?.lastName ?? ""}`.toLowerCase();
      const email = (w.client?.email ?? "").toLowerCase();
      const phone = (w.client?.mobile ?? "").toLowerCase();
      const wId = (w.withdrawalId ?? "").toLowerCase();
      const apd = asRecord(w.adminPaymentDetails);
      const dd = asRecord(w.destinationDetails);
      const utr = String(apd.transactionId ?? "").toLowerCase();
      const destAcc = String(
        dd.accountNumber ?? dd.walletId ?? ""
      ).toLowerCase();
      return (
        clientName.includes(search) ||
        email.includes(search) ||
        phone.includes(search) ||
        wId.includes(search) ||
        utr.includes(search) ||
        destAcc.includes(search)
      );
    });
  }

  const totalRecords = filteredLedger.length;
  const totalPages = Math.max(1, Math.ceil(totalRecords / limit));
  const paginated = filteredLedger.slice(skip, skip + limit);

  const profitLedger = paginated.map((w) => {
    const fs = asRecord(w.financialSettlement);
    const apd = asRecord(w.adminPaymentDetails);
    const adminComm = Number(
      fs.adminCommissionDeducted ?? apd.adminCommission ?? 0
    );
    const adminCommPct = Number(
      fs.adminCommissionPercentage ??
        apd.adminCommissionPercentage ??
        (w.amount > 0 ? Number(((adminComm / w.amount) * 100).toFixed(2)) : 0)
    );
    const vendorComm = Number(
      fs.totalVendorCommissionAtTime ?? apd.totalVendorCommissionDeducted ?? 0
    );
    const combinedComm = Number(
      fs.totalCombinedCommission ?? adminComm + vendorComm
    );
    const reqAmount = Number(fs.requestedAmount ?? w.amount ?? 0);
    const netPaid = Number(
      fs.netAmountReceived ?? apd.paidAmount ?? reqAmount - combinedComm
    );

    return {
      id: w.id,
      withdrawalId: w.withdrawalId,
      client: w.client,
      amount: reqAmount,
      adminCommissionPercentage: adminCommPct,
      adminProfitAmount: Number(adminComm.toFixed(2)),
      vendorCommissionDeducted: Number(vendorComm.toFixed(2)),
      totalCombinedCommission: Number(combinedComm.toFixed(2)),
      netPaidAmount: Number(netPaid.toFixed(2)),
      destinationType: w.destinationType,
      destinationDetails: w.destinationDetails,
      transactionId: String(apd.transactionId ?? "N/A"),
      paymentProof: typeof apd.paymentProof === "string" ? apd.paymentProof : null,
      status: w.status,
      createdAt: w.createdAt,
      settledAt: fs.settledAt ?? apd.paidAt ?? null,
    };
  });

  return {
    summary: {
      totalRealizedProfit: Number(totalRealizedProfit.toFixed(2)),
      totalPendingProfit: Number(totalPendingProfit.toFixed(2)),
      totalCombinedProfit: Number(
        (totalRealizedProfit + totalPendingProfit).toFixed(2)
      ),
      totalSettledVolume: Number(totalSettledVolume.toFixed(2)),
      totalVendorCommissionDeducted: Number(
        totalVendorCommissionDeducted.toFixed(2)
      ),
      totalCombinedCommission: Number(totalCombinedCommission.toFixed(2)),
      totalNetPaidToClients: Number(totalNetPaidToClients.toFixed(2)),
      avgProfitMargin,
      totalSettledCount,
      totalPendingCount,
      totalProfitableClientsCount: clientBreakdown.length,
    },
    clientBreakdown,
    profitLedger,
    pagination: {
      page,
      limit,
      totalPages,
      totalRecords,
    },
  };
};
