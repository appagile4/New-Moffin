import crypto from "node:crypto";
import type {
  Prisma,
  VendorWallet,
  WalletReferenceType,
  WalletTransaction,
  WalletTransactionType,
} from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import { runTransaction } from "../utils/dbTransaction.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";
import {
  getKolkataDate,
  getMonthDateRange,
  recalculateVendorMonthlyTier,
} from "./tierCalculation.service.js";
import {
  enqueueOutboxNotifications,
  flushNotificationOutboxByKeys,
} from "./pushNotification.service.js";

export const generateTransactionNumber = (prefix = "WTX"): string => {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase().slice(0, 5);
  return `${prefix}-${ts}-${rand}`;
};

export const getOrCreateVendorWallet = async (
  vendorId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<VendorWallet> => {
  const existing = await db.vendorWallet.findUnique({ where: { vendorId } });
  if (existing) return existing;

  await db.vendorWallet.createMany({
    data: [
      {
        vendorId,
        balance: 0,
        lockedBalance: 0,
        totalDeposited: 0,
        totalWithdrawn: 0,
        totalCommissionEarned: 0,
        commissionBalance: 0,
        totalClientTransacted: 0,
        currency: "INR",
        isActive: true,
      },
    ],
    skipDuplicates: true,
  });

  return db.vendorWallet.findUniqueOrThrow({ where: { vendorId } });
};

export const creditWallet = async ({
  vendorId,
  amount,
  transactionType = "CREDIT_TOPUP",
  referenceType = "TopUpRequest",
  referenceId,
  description = "",
  createdBy = "system",
  db,
  skipTierRecalc = false,
  suppressNotification = false,
}: {
  vendorId: string;
  amount: number;
  transactionType?: WalletTransactionType;
  referenceType?: WalletReferenceType;
  referenceId: string;
  description?: string;
  createdBy?: string;
  db?: Prisma.TransactionClient;
  skipTierRecalc?: boolean;
  suppressNotification?: boolean;
}): Promise<{
  wallet: VendorWallet;
  transaction: WalletTransaction;
  outboxKeys: string[];
}> => {
  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    throw new AppError("Credit amount must be greater than zero", 400);
  }

  const run = async (tx: Prisma.TransactionClient) => {
    const wallet = await getOrCreateVendorWallet(vendorId, tx);
    const balanceBefore = wallet.balance;

    const updatedWallet = await tx.vendorWallet.update({
      where: { id: wallet.id },
      data: {
        balance: { increment: numAmount },
        ...(transactionType === "CREDIT_TOPUP"
          ? { totalDeposited: { increment: numAmount } }
          : {}),
        ...(transactionType === "COMMISSION_CREDIT"
          ? {
              commissionBalance: { increment: numAmount },
              totalCommissionEarned: { increment: numAmount },
            }
          : {}),
      },
    });

    const transaction = await tx.walletTransaction.create({
      data: {
        transactionNumber: generateTransactionNumber(
          transactionType === "COMMISSION_CREDIT" ? "COMM" : "WTX"
        ),
        vendorId,
        walletId: wallet.id,
        transactionType,
        amount: numAmount,
        balanceBefore,
        balanceAfter: updatedWallet.balance,
        referenceType,
        referenceId,
        description,
        createdBy: String(createdBy || "system"),
      },
    });

    if (transactionType === "CREDIT_TOPUP" && !skipTierRecalc) {
      await recalculateVendorMonthlyTier(vendorId, {
        topUpAmount: numAmount,
        reason: "Wallet credited via approved top-up",
        db: tx,
      });
    }

    let outboxKeys: string[] = [];
    if (!suppressNotification) {
      const availableBal = Math.max(
        0,
        updatedWallet.balance - updatedWallet.lockedBalance
      );
      outboxKeys = await enqueueOutboxNotifications(tx, [
        {
          ownerRole: "vendor",
          userId: vendorId,
          category: "wallet",
          type:
            transactionType === "COMMISSION_CREDIT"
              ? "commission_credited"
              : "wallet_credited",
          title: "Amount Credited",
          body: `₹${numAmount.toLocaleString("en-IN")} has been credited to your wallet. Available balance: ₹${availableBal.toLocaleString("en-IN")}.`,
          screen:
            transactionType === "COMMISSION_CREDIT"
              ? "/(vendor)/commission"
              : "/(vendor)/dashboard",
          channelId: "payments",
          priority: "high",
          relatedTransactionId: transaction.transactionNumber,
          idempotencyKey: `wallet_credit:${transaction.id}`,
          data: {
            amount: numAmount,
            balance: availableBal,
            walletBalance: updatedWallet.balance,
            transactionNumber: transaction.transactionNumber,
            transactionType,
            referenceId,
          },
        },
      ]);
    }

    return { wallet: updatedWallet, transaction, outboxKeys };
  };

  if (db) {
    return run(db);
  }
  const res = await runTransaction(run);
  if (res.outboxKeys.length > 0) {
    void flushNotificationOutboxByKeys(res.outboxKeys);
  }
  return res;
};

export const debitWallet = async ({
  vendorId,
  amount,
  transactionType = "DEBIT_CLIENT_TRANSACTION",
  referenceType = "ClientTransaction",
  referenceId,
  description = "",
  createdBy = "system",
  db,
  skipTierRecalc = false,
  suppressNotification = false,
}: {
  vendorId: string;
  amount: number;
  transactionType?: WalletTransactionType;
  referenceType?: WalletReferenceType;
  referenceId: string;
  description?: string;
  createdBy?: string;
  db?: Prisma.TransactionClient;
  skipTierRecalc?: boolean;
  suppressNotification?: boolean;
}): Promise<{
  wallet: VendorWallet;
  transaction: WalletTransaction;
  outboxKeys: string[];
}> => {
  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    throw new AppError("Debit amount must be greater than zero", 400);
  }

  const run = async (tx: Prisma.TransactionClient) => {
    const wallet = await getOrCreateVendorWallet(vendorId, tx);
    const availableBalance = Math.max(0, wallet.balance - wallet.lockedBalance);
    if (availableBalance < numAmount) {
      throw new AppError(
        `Insufficient wallet balance. Available: ₹${availableBalance}, Required: ₹${numAmount}`,
        400
      );
    }

    const updatedCount = await tx.vendorWallet.updateMany({
      where: {
        id: wallet.id,
        balance: { gte: numAmount },
      },
      data: {
        balance: { decrement: numAmount },
        ...(transactionType === "DEBIT_CLIENT_TRANSACTION"
          ? { totalClientTransacted: { increment: numAmount } }
          : {}),
        ...(transactionType === "WITHDRAWAL"
          ? { totalWithdrawn: { increment: numAmount } }
          : {}),
      },
    });

    if (updatedCount.count === 0) {
      throw new AppError("Concurrent balance change prevented debit", 400);
    }

    const updatedWallet = await tx.vendorWallet.findUniqueOrThrow({
      where: { id: wallet.id },
    });

    const transaction = await tx.walletTransaction.create({
      data: {
        transactionNumber: generateTransactionNumber("WTX"),
        vendorId,
        walletId: wallet.id,
        transactionType,
        amount: numAmount,
        balanceBefore: wallet.balance,
        balanceAfter: updatedWallet.balance,
        referenceType,
        referenceId,
        description,
        createdBy: String(createdBy || "system"),
      },
    });

    let outboxKeys: string[] = [];
    if (!suppressNotification) {
      const availAfter = Math.max(
        0,
        updatedWallet.balance - updatedWallet.lockedBalance
      );
      outboxKeys = await enqueueOutboxNotifications(tx, [
        {
          ownerRole: "vendor",
          userId: vendorId,
          category: "wallet",
          type: "wallet_debited",
          title: "Amount Debited",
          body: `₹${numAmount.toLocaleString("en-IN")} has been debited from your wallet. Available balance: ₹${availAfter.toLocaleString("en-IN")}. Ref: ${transaction.transactionNumber}${description ? ` (${description})` : ""}.`,
          screen: "/(vendor)/statement",
          channelId: "payments",
          priority: "high",
          relatedTransactionId: transaction.transactionNumber,
          idempotencyKey: `wallet_debit:${transaction.id}`,
          data: {
            amount: numAmount,
            balance: availAfter,
            walletBalance: updatedWallet.balance,
            transactionNumber: transaction.transactionNumber,
            transactionType,
            referenceId,
          },
        },
      ]);
    }

    return { wallet: updatedWallet, transaction, outboxKeys };
  };

  if (db) {
    return run(db);
  }
  const res = await runTransaction(run);
  if (res.outboxKeys.length > 0) {
    void flushNotificationOutboxByKeys(res.outboxKeys);
  }
  return res;
};

export const getWalletBalance = async (vendorId: string) => {
  const wallet = await getOrCreateVendorWallet(vendorId);
  const availableBalance = Math.max(0, wallet.balance - wallet.lockedBalance);

  return {
    walletId: wallet.id,
    vendorId: wallet.vendorId,
    balance: wallet.balance,
    lockedBalance: wallet.lockedBalance,
    availableBalance,
    totalDeposited: wallet.totalDeposited,
    totalWithdrawn: wallet.totalWithdrawn,
    totalCommissionEarned: wallet.totalCommissionEarned,
    commissionBalance: wallet.commissionBalance,
    totalClientTransacted: wallet.totalClientTransacted,
    currency: wallet.currency,
    isActive: wallet.isActive,
  };
};

const VALID_WALLET_TX_TYPES = new Set<WalletTransactionType>([
  "CREDIT_TOPUP",
  "DEBIT_CLIENT_TRANSACTION",
  "COMMISSION_CREDIT",
  "WITHDRAWAL",
  "ADJUSTMENT",
]);

const resolveTimeframeStart = (timeframe: string): Date | null => {
  const nowIst = getKolkataDate();
  const istOffsetMs = 330 * 60 * 1000;

  if (timeframe === "today") {
    return new Date(
      Date.UTC(nowIst.year, nowIst.month - 1, nowIst.day, 0, 0, 0, 0) - istOffsetMs
    );
  }
  if (timeframe === "week") {
    const startOfTodayMs =
      Date.UTC(nowIst.year, nowIst.month - 1, nowIst.day, 0, 0, 0, 0) - istOffsetMs;
    return new Date(startOfTodayMs - 6 * 24 * 60 * 60 * 1000);
  }
  if (timeframe === "month") {
    return new Date(
      Date.UTC(nowIst.year, nowIst.month - 1, 1, 0, 0, 0, 0) - istOffsetMs
    );
  }
  if (timeframe === "year") {
    return new Date(Date.UTC(nowIst.year, 0, 1, 0, 0, 0, 0) - istOffsetMs);
  }
  return null;
};

const resolveCreatedAtFilter = (query: {
  timeframe?: unknown;
  period?: unknown;
  month?: unknown;
  year?: unknown;
}): Prisma.DateTimeFilter | undefined => {
  const istOffsetMs = 330 * 60 * 1000;
  const rawYear = Number(query.year);
  const rawMonth = Number(query.month);
  const hasValidYear =
    Number.isInteger(rawYear) && rawYear >= 2020 && rawYear <= 2100;
  const hasValidMonth =
    Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12;

  if (hasValidYear && hasValidMonth) {
    const { start, end } = getMonthDateRange(rawYear, rawMonth);
    return { gte: start, lt: end };
  }

  if (hasValidYear) {
    return {
      gte: new Date(Date.UTC(rawYear, 0, 1, 0, 0, 0, 0) - istOffsetMs),
      lt: new Date(Date.UTC(rawYear + 1, 0, 1, 0, 0, 0, 0) - istOffsetMs),
    };
  }

  const tf = String(query.timeframe ?? query.period ?? "")
    .trim()
    .toLowerCase();

  if (!tf || tf === "all" || tf === "all_time") {
    return undefined;
  }

  if (tf === "last_month" || tf === "lastmonth") {
    const nowIst = getKolkataDate();
    const prevMonth = nowIst.month === 1 ? 12 : nowIst.month - 1;
    const prevYear = nowIst.month === 1 ? nowIst.year - 1 : nowIst.year;
    const { start, end } = getMonthDateRange(prevYear, prevMonth);
    return { gte: start, lt: end };
  }

  const normalizedTf =
    tf === "this_week"
      ? "week"
      : tf === "this_month"
        ? "month"
        : tf === "this_year"
          ? "year"
          : tf;

  const startDate = resolveTimeframeStart(normalizedTf);
  return startDate ? { gte: startDate } : undefined;
};

export const getWalletTransactions = async (
  vendorId: string,
  query: {
    page?: unknown;
    limit?: unknown;
    transactionType?: unknown;
    timeframe?: unknown;
    period?: unknown;
    month?: unknown;
    year?: unknown;
  } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );

  const where: Prisma.WalletTransactionWhereInput = { vendorId };
  if (typeof query.transactionType === "string" && query.transactionType !== "all") {
    const raw = query.transactionType.trim();
    if (raw.toUpperCase() === "COMMISSION") {
      where.transactionType = { in: ["COMMISSION_CREDIT", "WITHDRAWAL"] };
    } else if (raw.includes(",")) {
      const types = raw
        .split(",")
        .map((t) => t.trim() as WalletTransactionType)
        .filter((t) => VALID_WALLET_TX_TYPES.has(t));
      if (types.length > 0) {
        where.transactionType = { in: types };
      }
    } else if (VALID_WALLET_TX_TYPES.has(raw as WalletTransactionType)) {
      where.transactionType = raw as WalletTransactionType;
    }
  }

  const createdAtFilter = resolveCreatedAtFilter(query);
  if (createdAtFilter) {
    where.createdAt = createdAtFilter;
  }

  const [transactions, total] = await Promise.all([
    prisma.walletTransaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.walletTransaction.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    transactions,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasMore: page < totalPages,
    },
  };
};

export const getVendorCommissionTransactions = async (
  vendorId: string,
  query: {
    page?: unknown;
    limit?: unknown;
    type?: unknown;
    timeframe?: unknown;
    period?: unknown;
    month?: unknown;
    year?: unknown;
  } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    10,
    100
  );

  const rawType = String(query.type ?? "all").trim().toLowerCase();
  const typeFilter: WalletTransactionType[] =
    rawType === "earned" || rawType === "credit" || rawType === "commission_credit"
      ? ["COMMISSION_CREDIT"]
      : rawType === "withdrawn" || rawType === "debit" || rawType === "withdrawal"
        ? ["WITHDRAWAL"]
        : ["COMMISSION_CREDIT", "WITHDRAWAL"];

  const createdAtFilter = resolveCreatedAtFilter(query);
  const where: Prisma.WalletTransactionWhereInput = {
    vendorId,
    transactionType: { in: typeFilter },
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
  };

  const summaryWhere: Prisma.WalletTransactionWhereInput = {
    vendorId,
    transactionType: { in: ["COMMISSION_CREDIT", "WITHDRAWAL"] },
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
  };

  const [wallet, rows, total, periodGrouped] = await Promise.all([
    getOrCreateVendorWallet(vendorId),
    prisma.walletTransaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.walletTransaction.count({ where }),
    prisma.walletTransaction.groupBy({
      by: ["transactionType"],
      where: summaryWhere,
      _sum: { amount: true },
    }),
  ]);

  const clientRefIds = rows
    .filter((r) => r.transactionType === "COMMISSION_CREDIT" && r.referenceId)
    .map((r) => r.referenceId);
  const withdrawalRefIds = rows
    .filter((r) => r.transactionType === "WITHDRAWAL" && r.referenceId)
    .map((r) => r.referenceId);

  const [clientTxs, withdrawals] = await Promise.all([
    clientRefIds.length > 0
      ? prisma.clientTransaction.findMany({
          where: { vendorId, transactionId: { in: clientRefIds } },
          include: {
            client: { select: { firstName: true, lastName: true } },
          },
        })
      : Promise.resolve([]),
    withdrawalRefIds.length > 0
      ? prisma.vendorWithdrawal.findMany({
          where: { vendorId, withdrawalId: { in: withdrawalRefIds } },
        })
      : Promise.resolve([]),
  ]);

  const clientTxMap = new Map(clientTxs.map((c) => [c.transactionId, c]));
  const withdrawalMap = new Map(withdrawals.map((w) => [w.withdrawalId, w]));

  const transactions = rows.map((row) => {
    const clientTx =
      row.transactionType === "COMMISSION_CREDIT"
        ? clientTxMap.get(row.referenceId)
        : undefined;
    const withdrawal =
      row.transactionType === "WITHDRAWAL"
        ? withdrawalMap.get(row.referenceId)
        : undefined;
    const adminDetails =
      (withdrawal?.adminPaymentDetails as Record<string, unknown> | null) ?? null;
    const destDetails =
      (withdrawal?.destinationDetails as Record<string, unknown> | null) ?? null;

    return {
      ...row,
      kind: row.transactionType === "COMMISSION_CREDIT" ? "earned" : "withdrawn",
      clientName: clientTx?.client
        ? `${clientTx.client.firstName} ${clientTx.client.lastName}`.trim()
        : null,
      orderAmount: clientTx?.approvedAmount ?? null,
      commissionPercentage: clientTx?.commissionPercentage ?? null,
      tierName: clientTx?.tierAtTransaction ?? null,
      externalUtr:
        clientTx?.externalTransactionId ??
        (typeof adminDetails?.transactionId === "string"
          ? adminDetails.transactionId
          : null),
      withdrawalDestination:
        (typeof destDetails?.bankName === "string" && destDetails.bankName) ||
        (typeof destDetails?.walletName === "string" && destDetails.walletName) ||
        null,
      withdrawalStatus: withdrawal?.status ?? null,
    };
  });

  let periodEarned = 0;
  let periodWithdrawn = 0;
  for (const g of periodGrouped) {
    const val = Number(g._sum.amount || 0);
    if (g.transactionType === "COMMISSION_CREDIT") periodEarned = val;
    else if (g.transactionType === "WITHDRAWAL") periodWithdrawn = val;
  }

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    transactions,
    summary: {
      periodEarned: Number(periodEarned.toFixed(2)),
      periodWithdrawn: Number(periodWithdrawn.toFixed(2)),
      periodNet: Number((periodEarned - periodWithdrawn).toFixed(2)),
      commissionBalance: wallet.commissionBalance,
      totalCommissionEarned: wallet.totalCommissionEarned,
      totalWithdrawn: wallet.totalWithdrawn,
    },
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasMore: page < totalPages,
    },
  };
};

export const getVendorOverviewStats = async (
  vendorId: string,
  timeframe = "month"
) => {
  const startDate = resolveTimeframeStart(timeframe);
  const dateFilter = startDate ? { createdAt: { gte: startDate } } : {};

  const [wallet, groupedWalletTx, clientCommissionAgg] = await Promise.all([
    getOrCreateVendorWallet(vendorId),
    prisma.walletTransaction.groupBy({
      by: ["transactionType"],
      where: { vendorId, ...dateFilter },
      _sum: { amount: true },
    }),
    prisma.clientTransaction.aggregate({
      where: {
        vendorId,
        status: { in: ["APPROVED", "COMPLETED"] },
        ...dateFilter,
      },
      _sum: { commissionAmount: true },
    }),
  ]);

  let totalTopUp = 0;
  let totalDeposit = 0;
  let totalWithdraw = 0;
  let ledgerCommission = 0;

  for (const row of groupedWalletTx) {
    const sum = Number(row._sum.amount || 0);
    if (row.transactionType === "CREDIT_TOPUP") totalTopUp = sum;
    else if (row.transactionType === "DEBIT_CLIENT_TRANSACTION") totalDeposit = sum;
    else if (row.transactionType === "WITHDRAWAL") totalWithdraw = sum;
    else if (row.transactionType === "COMMISSION_CREDIT") ledgerCommission = sum;
  }

  const effectiveTotalTopUp =
    wallet.totalDeposited > 0
      ? Math.min(totalTopUp, wallet.totalDeposited)
      : totalTopUp;

  const clientCommission = Number(clientCommissionAgg._sum.commissionAmount || 0);
  const totalCommission = Math.max(ledgerCommission, clientCommission);
  const availableBalance = Math.max(0, wallet.balance - wallet.lockedBalance);

  return {
    totalTopUp: Number(effectiveTotalTopUp.toFixed(2)),
    totalDeposit: Number(totalDeposit.toFixed(2)),
    totalWithdraw: Number(totalWithdraw.toFixed(2)),
    totalCommission: Number(totalCommission.toFixed(2)),
    commissionBalance: wallet.commissionBalance,
    totalCommissionEarned: wallet.totalCommissionEarned,
    walletBalance: wallet.balance,
    availableBalance,
    timeframe,
  };
};
