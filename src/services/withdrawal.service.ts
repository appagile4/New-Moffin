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
import { generateTransactionNumber, getOrCreateVendorWallet } from "./wallet.service.js";

const MIN_WITHDRAWAL_AMOUNT = 25000;

const generateWithdrawalId = (prefix = "WTH"): string => {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase().slice(0, 5);
  return `${prefix}-${ts}-${rand}`;
};

const buildWithdrawalLookupWhere = (
  idOrCode: string,
  vendorId?: string
): Prisma.VendorWithdrawalWhereInput => ({
  ...(isValidUuid(idOrCode)
    ? { OR: [{ id: idOrCode }, { withdrawalId: idOrCode }] }
    : { withdrawalId: idOrCode }),
  ...(vendorId ? { vendorId } : {}),
});

export const createWithdrawalRequest = async ({
  vendorId,
  amount,
  destinationType,
  destinationDetails = {},
  selectedAccountId = null,
  isManualDestination = false,
  notes = "",
  ipAddress = null,
}: {
  vendorId: string;
  amount: number | string;
  destinationType: string;
  destinationDetails?: Record<string, unknown>;
  selectedAccountId?: string | null;
  isManualDestination?: boolean;
  notes?: string;
  ipAddress?: string | null;
}) => {
  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount < MIN_WITHDRAWAL_AMOUNT) {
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

  const [vendor, wallet] = await Promise.all([
    prisma.vendor.findUnique({ where: { id: vendorId } }),
    getOrCreateVendorWallet(vendorId),
  ]);

  if (!vendor || !vendor.isActive) {
    throw new AppError("Vendor account is inactive or not found", 404);
  }

  const availableCommission = Number(wallet.commissionBalance) || 0;
  if (availableCommission < numAmount) {
    throw new AppError(
      `Insufficient commission balance. Available: ₹${availableCommission.toLocaleString("en-IN")}, Requested: ₹${numAmount.toLocaleString("en-IN")}`,
      400
    );
  }

  let resolvedDestination: Prisma.InputJsonObject = {};
  let validSelectedAccountId: string | null = null;

  if (!isManualDestination && selectedAccountId) {
    if (!isValidUuid(selectedAccountId)) {
      throw new AppError("Invalid selectedAccountId format", 400);
    }

    if (destType === "bank") {
      const bank = await prisma.vendorBankAccount.findFirst({
        where: { id: selectedAccountId, vendorId, isActive: true },
      });
      if (!bank) {
        throw new AppError(
          "Selected bank account not found or inactive",
          404
        );
      }
      validSelectedAccountId = bank.id;
      resolvedDestination = {
        bankName: bank.bankName,
        accountNumber: bank.accountNumber,
        ifscCode: bank.ifscCode,
        accountHolderName: bank.accountHolderName,
        branchName: bank.branchName,
      };
    } else {
      const w = await prisma.vendorPaymentWallet.findFirst({
        where: { id: selectedAccountId, vendorId, isActive: true },
      });
      if (!w) {
        throw new AppError("Selected wallet not found or inactive", 404);
      }
      validSelectedAccountId = w.id;
      resolvedDestination = {
        walletName: w.walletName,
        walletId: w.walletId,
        qrCode: w.qrCode || null,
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
    const walletIdVal = String(destinationDetails.walletId ?? "").trim();
    const qrCode = destinationDetails.qrCode
      ? String(destinationDetails.qrCode).trim()
      : null;

    if (!walletName || !walletIdVal) {
      throw new AppError(
        "Wallet/UPI name and Wallet ID (VPA) are required",
        400
      );
    }
    resolvedDestination = {
      walletName,
      walletId: walletIdVal,
      qrCode,
    };
  }

  const withdrawalCode = generateWithdrawalId("WTH");
  const withdrawal = await prisma.vendorWithdrawal.create({
    data: {
      withdrawalId: withdrawalCode,
      vendorId,
      amount: numAmount,
      destinationType: destType,
      isManualDestination: Boolean(isManualDestination),
      selectedAccountId: validSelectedAccountId,
      destinationDetails: resolvedDestination,
      notes: notes ? String(notes).trim() : "",
      status: "PENDING_ADMIN_PAYMENT",
    },
  });

  await logAction({
    actor: vendorId,
    actorRole: "vendor",
    action: "VENDOR_COMMISSION_WITHDRAWAL_REQUESTED",
    targetType: "VendorWithdrawal",
    targetId: withdrawal.id,
    metadata: {
      withdrawalId: withdrawal.withdrawalId,
      amount: numAmount,
      destinationType: destType,
      availableCommission,
    },
    ipAddress,
  });

  emitRealtimeEvent({
    event: "withdrawal:updated",
    vendorId,
    payload: {
      scope: "vendor",
      action: "created",
      withdrawalId: withdrawal.withdrawalId,
      status: withdrawal.status,
      amount: numAmount,
    },
  });

  return {
    success: true,
    message:
      "Commission withdrawal request submitted successfully. Awaiting Admin payment.",
    withdrawal,
  };
};

export const getVendorWithdrawals = async (
  vendorId: string,
  query: { page?: unknown; limit?: unknown; status?: unknown } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );

  const where: Prisma.VendorWithdrawalWhereInput = { vendorId };
  if (typeof query.status === "string" && query.status !== "all") {
    where.status = query.status as VendorWithdrawalStatus;
  }

  const [withdrawals, total, wallet] = await Promise.all([
    prisma.vendorWithdrawal.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.vendorWithdrawal.count({ where }),
    getOrCreateVendorWallet(vendorId),
  ]);

  return {
    withdrawals,
    summary: {
      commissionBalance: wallet.commissionBalance,
      totalCommissionEarned: wallet.totalCommissionEarned,
      totalWithdrawn: wallet.totalWithdrawn,
      minWithdrawalLimit: MIN_WITHDRAWAL_AMOUNT,
    },
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getVendorWithdrawalById = async (
  withdrawalId: string,
  vendorId?: string
) => {
  const doc = await prisma.vendorWithdrawal.findFirst({
    where: buildWithdrawalLookupWhere(withdrawalId, vendorId),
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
    },
  });

  if (!doc) {
    throw new AppError(
      "Withdrawal request not found or access unauthorized",
      404
    );
  }
  return doc;
};

export const adminGetWithdrawals = async (
  query: {
    page?: unknown;
    limit?: unknown;
    status?: unknown;
    search?: unknown;
  } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );

  const where: Prisma.VendorWithdrawalWhereInput = {};
  if (typeof query.status === "string" && query.status !== "all") {
    where.status = query.status as VendorWithdrawalStatus;
  }

  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search) {
    where.OR = [
      { withdrawalId: { contains: search, mode: "insensitive" } },
      { notes: { contains: search, mode: "insensitive" } },
      {
        vendor: {
          OR: [
            { firstName: { contains: search, mode: "insensitive" } },
            { lastName: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
          ],
        },
      },
    ];
  }

  const [withdrawals, total, grouped] = await Promise.all([
    prisma.vendorWithdrawal.findMany({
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
          },
        },
      },
    }),
    prisma.vendorWithdrawal.count({ where }),
    prisma.vendorWithdrawal.groupBy({
      by: ["status"],
      _count: { _all: true },
      _sum: { amount: true },
    }),
  ]);

  const byStatus = new Map(grouped.map((g) => [g.status, g]));
  const stats = {
    totalCount: grouped.reduce((acc, g) => acc + g._count._all, 0),
    pendingAdminPaymentCount:
      byStatus.get("PENDING_ADMIN_PAYMENT")?._count._all ?? 0,
    paymentSentCount: byStatus.get("PAYMENT_SENT_BY_ADMIN")?._count._all ?? 0,
    approvedCount: byStatus.get("APPROVED")?._count._all ?? 0,
    rejectedCount: byStatus.get("REJECTED")?._count._all ?? 0,
    approvedVolume: byStatus.get("APPROVED")?._sum.amount ?? 0,
    pendingVolume: byStatus.get("PENDING_ADMIN_PAYMENT")?._sum.amount ?? 0,
  };

  return {
    withdrawals,
    stats,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const adminSendWithdrawalPayment = async ({
  withdrawalId,
  adminId,
  transactionId,
  paymentProof = null,
  adminNotes = "",
  ipAddress = null,
}: {
  withdrawalId: string;
  adminId: string;
  transactionId: string;
  paymentProof?: string | null;
  adminNotes?: string;
  ipAddress?: string | null;
}) => {
  const cleanTxId = transactionId ? String(transactionId).trim() : "";
  if (!cleanTxId) {
    throw new AppError(
      "Bank Reference / UTR Transaction ID is required",
      400
    );
  }

  const existing = await prisma.vendorWithdrawal.findFirst({
    where: buildWithdrawalLookupWhere(withdrawalId),
  });
  if (!existing) {
    throw new AppError("Withdrawal request not found", 404);
  }
  if (existing.status === "APPROVED") {
    throw new AppError(
      "This withdrawal has already been approved and settled",
      400
    );
  }
  if (existing.status === "REJECTED") {
    throw new AppError(
      "This withdrawal was rejected and cannot be paid",
      400
    );
  }

  const previousAdminDetails =
    (existing.adminPaymentDetails as Record<string, unknown> | null) ?? {};

  const updated = await prisma.vendorWithdrawal.update({
    where: { id: existing.id },
    data: {
      status: "PAYMENT_SENT_BY_ADMIN",
      adminPaymentDetails: {
        paidAmount: existing.amount,
        transactionId: cleanTxId,
        paymentProof:
          paymentProof ?? (previousAdminDetails.paymentProof as string | null) ?? null,
        adminNotes: adminNotes ? String(adminNotes).trim() : "",
        paidAt: new Date().toISOString(),
        paidBy: adminId,
      },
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
    },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "ADMIN_WITHDRAWAL_PAYMENT_SENT",
    targetType: "VendorWithdrawal",
    targetId: updated.id,
    metadata: {
      withdrawalId: updated.withdrawalId,
      vendorId: updated.vendorId,
      amount: updated.amount,
      transactionId: cleanTxId,
    },
    ipAddress,
  });

  emitRealtimeEvent({
    event: "withdrawal:updated",
    vendorId: updated.vendorId,
    payload: {
      scope: "vendor",
      action: "payment_sent",
      withdrawalId: updated.withdrawalId,
      status: updated.status,
    },
  });

  return {
    success: true,
    message:
      "Payment proof and UTR submitted. Sent to vendor for verification & confirmation.",
    withdrawal: updated,
  };
};

export const vendorApproveWithdrawal = async (
  withdrawalId: string,
  vendorId: string,
  ipAddress: string | null = null
) => {
  const result = await runTransaction(async (trx) => {
    const withdrawal = await trx.vendorWithdrawal.findFirst({
      where: buildWithdrawalLookupWhere(withdrawalId, vendorId),
    });

    if (!withdrawal) {
      throw new AppError(
        "Withdrawal request not found or unauthorized",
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
        `Cannot approve withdrawal with status "${withdrawal.status}". Admin must send payment first.`,
        400
      );
    }

    const amount = Number(withdrawal.amount);
    const wallet = await getOrCreateVendorWallet(vendorId, trx);
    const commissionBalanceBefore = wallet.commissionBalance;
    if (commissionBalanceBefore < amount) {
      throw new AppError(
        `Insufficient commission balance during settlement. Required: ₹${amount}, Available: ₹${commissionBalanceBefore}`,
        400
      );
    }

    const totalWithdrawnBefore = wallet.totalWithdrawn;
    const updatedWallet = await trx.vendorWallet.update({
      where: { id: wallet.id },
      data: {
        commissionBalance: { decrement: amount },
        totalWithdrawn: { increment: amount },
      },
    });

    const adminDetails =
      (withdrawal.adminPaymentDetails as Record<string, unknown> | null) ?? {};
    const utrRef = String(adminDetails.transactionId || withdrawal.withdrawalId);

    await trx.walletTransaction.create({
      data: {
        transactionNumber: generateTransactionNumber("WTX"),
        vendorId,
        walletId: wallet.id,
        transactionType: "WITHDRAWAL",
        amount,
        balanceBefore: commissionBalanceBefore,
        balanceAfter: updatedWallet.commissionBalance,
        referenceType: "Withdrawal",
        referenceId: withdrawal.withdrawalId,
        description: `Commission withdrawal payout received & confirmed (UTR: ${utrRef})`,
        createdBy: "vendor",
      },
    });

    const settledAt = new Date();
    const updatedWithdrawal = await trx.vendorWithdrawal.update({
      where: { id: withdrawal.id },
      data: {
        status: "APPROVED",
        vendorConfirmation: {
          isApproved: true,
          confirmedAt: settledAt.toISOString(),
          rejectionReason: null,
        },
        financialSettlement: {
          commissionBalanceBefore,
          commissionBalanceAfter: updatedWallet.commissionBalance,
          totalWithdrawnBefore,
          totalWithdrawnAfter: updatedWallet.totalWithdrawn,
          settledAt: settledAt.toISOString(),
        },
      },
    });

    await logAction({
      actor: vendorId,
      actorRole: "vendor",
      action: "VENDOR_WITHDRAWAL_APPROVED_AND_SETTLED",
      targetType: "VendorWithdrawal",
      targetId: withdrawal.id,
      metadata: {
        withdrawalId: withdrawal.withdrawalId,
        amount,
        commissionBalanceAfter: updatedWallet.commissionBalance,
        totalWithdrawnAfter: updatedWallet.totalWithdrawn,
        utr: adminDetails.transactionId ?? null,
      },
      ipAddress,
      db: trx,
    });

    return {
      success: true,
      message:
        "Withdrawal confirmed successfully! Commission deducted and total withdrawn updated.",
      data: {
        withdrawal: updatedWithdrawal,
        withdrawalId: updatedWithdrawal.withdrawalId,
        status: updatedWithdrawal.status,
        amount,
        commissionBalance: updatedWallet.commissionBalance,
        totalWithdrawn: updatedWallet.totalWithdrawn,
        settledAt,
      },
    };
  });

  emitRealtimeEvent({
    event: "withdrawal:updated",
    vendorId,
    payload: {
      scope: "vendor",
      action: "approved",
      withdrawalId: result.data.withdrawalId,
      status: result.data.status,
    },
  });
  emitRealtimeEvent({
    event: "wallet:updated",
    vendorId,
    payload: {
      action: "withdrawal_settled",
      commissionBalance: result.data.commissionBalance,
      totalWithdrawn: result.data.totalWithdrawn,
    },
  });

  return result;
};

export const vendorRejectWithdrawal = async (
  withdrawalId: string,
  vendorId: string,
  rejectionReason: string | null = null,
  ipAddress: string | null = null
) => {
  const existing = await prisma.vendorWithdrawal.findFirst({
    where: buildWithdrawalLookupWhere(withdrawalId, vendorId),
  });
  if (!existing) {
    throw new AppError(
      "Withdrawal request not found or unauthorized",
      404
    );
  }
  if (existing.status === "APPROVED") {
    throw new AppError(
      "This withdrawal has already been approved and settled; it cannot be rejected",
      400
    );
  }
  if (existing.status === "REJECTED") {
    throw new AppError(
      "This withdrawal has already been marked as rejected",
      400
    );
  }

  const reason =
    rejectionReason?.trim() ||
    "Payment not received in specified destination account";

  const updated = await prisma.vendorWithdrawal.update({
    where: { id: existing.id },
    data: {
      status: "REJECTED",
      vendorConfirmation: {
        isApproved: false,
        confirmedAt: new Date().toISOString(),
        rejectionReason: reason,
      },
    },
  });

  await logAction({
    actor: vendorId,
    actorRole: "vendor",
    action: "VENDOR_WITHDRAWAL_REJECTED",
    targetType: "VendorWithdrawal",
    targetId: updated.id,
    metadata: {
      withdrawalId: updated.withdrawalId,
      amount: updated.amount,
      rejectionReason: reason,
    },
    ipAddress,
  });

  emitRealtimeEvent({
    event: "withdrawal:updated",
    vendorId,
    payload: {
      scope: "vendor",
      action: "rejected",
      withdrawalId: updated.withdrawalId,
      status: updated.status,
    },
  });

  return {
    success: true,
    message:
      "Withdrawal marked as rejected. No commission balance was deducted.",
    withdrawal: updated,
  };
};
