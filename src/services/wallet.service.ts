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
import { getKolkataDate, recalculateVendorMonthlyTier } from "./tierCalculation.service.js";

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
}): Promise<{ wallet: VendorWallet; transaction: WalletTransaction }> => {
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

    return { wallet: updatedWallet, transaction };
  };

  return db ? run(db) : runTransaction(run);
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
}): Promise<{ wallet: VendorWallet; transaction: WalletTransaction }> => {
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

    return { wallet: updatedWallet, transaction };
  };

  return db ? run(db) : runTransaction(run);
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

export const getWalletTransactions = async (
  vendorId: string,
  query: { page?: unknown; limit?: unknown; transactionType?: unknown } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );

  const where: Prisma.WalletTransactionWhereInput = { vendorId };
  if (
    typeof query.transactionType === "string" &&
    query.transactionType !== "all" &&
    [
      "CREDIT_TOPUP",
      "DEBIT_CLIENT_TRANSACTION",
      "COMMISSION_CREDIT",
      "WITHDRAWAL",
      "ADJUSTMENT",
    ].includes(query.transactionType)
  ) {
    where.transactionType = query.transactionType as WalletTransactionType;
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

  return {
    transactions,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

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

  const clientCommission = Number(clientCommissionAgg._sum.commissionAmount || 0);
  const totalCommission = Math.max(ledgerCommission, clientCommission);
  const availableBalance = Math.max(0, wallet.balance - wallet.lockedBalance);

  return {
    totalTopUp: Number(totalTopUp.toFixed(2)),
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
