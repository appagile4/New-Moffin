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
import { recordFinancialAudit, recordVendorActivity } from "./financialAudit.service.js";
import {
  enqueueOutboxNotifications,
  flushNotificationOutboxByKeys,
  notifyActiveAdmins,
  sendNotificationToUser,
} from "./pushNotification.service.js";
import {
  getVendorWithdrawalEligibilitySummary,
  REQUIRED_SILVER_V_ACHIEVEMENTS,
} from "./tierCalculation.service.js";
import { generateTransactionNumber, getOrCreateVendorWallet } from "./wallet.service.js";

export const MIN_WITHDRAWAL_AMOUNT = 25000;

const isValidIfscOrRoutingCode = (code: string): boolean => {
  const clean = code.trim().toUpperCase();
  if (/^[A-Z]{4}0[A-Z0-9]{6}$/.test(clean)) return true;
  return /^[A-Z0-9]{6,20}$/.test(clean);
};

const isValidBankDetails = (bank: {
  bankName?: string | null;
  accountNumber?: string | null;
  ifscCode?: string | null;
  accountHolderName?: string | null;
}): boolean => {
  const bankName = String(bank.bankName ?? "").trim();
  const accountNumber = String(bank.accountNumber ?? "").trim();
  const ifscCode = String(bank.ifscCode ?? "").trim().toUpperCase();
  const accountHolderName = String(bank.accountHolderName ?? "").trim();

  if (bankName.length < 2 || accountHolderName.length < 2) return false;
  if (!/^[A-Za-z0-9\-]{6,34}$/.test(accountNumber)) return false;
  if (!isValidIfscOrRoutingCode(ifscCode)) return false;
  return true;
};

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

  const [vendor, wallet, eligibility, activeBanks] = await Promise.all([
    prisma.vendor.findUnique({ where: { id: vendorId } }),
    getOrCreateVendorWallet(vendorId),
    getVendorWithdrawalEligibilitySummary(vendorId),
    prisma.vendorBankAccount.findMany({
      where: { vendorId, isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    }),
  ]);

  // 5. Vendor account must be active and authorized
  if (!vendor) {
    throw new AppError("Vendor account not found", 404);
  }
  if (!vendor.isActive || !vendor.isEmailVerified) {
    throw new AppError(
      "Vendor account is inactive or unauthorized for withdrawals",
      403
    );
  }

  // 1. Vendor must have achieved Silver V Tier at least 2 times in lifetime
  if (!eligibility.isWithdrawalEligible) {
    throw new AppError(
      eligibility.silverVAchievementCount === 1
        ? "Complete one more Silver V Tier achievement to unlock withdrawals."
        : "Withdrawal locked: Achieve Silver V Tier at least 2 times in your lifetime to unlock withdrawals.",
      403
    );
  }

  // 2. Minimum withdrawal amount must be ₹25,000
  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount < MIN_WITHDRAWAL_AMOUNT) {
    throw new AppError("Minimum withdrawal amount is ₹25,000.", 400);
  }

  // 4. Vendor must have valid, verified withdrawal bank details (KYC approved + active valid bank)
  if (vendor.verificationStatus !== "approved") {
    throw new AppError(
      "Valid verified KYC verification is required before submitting withdrawal requests.",
      403
    );
  }
  const validBankAccounts = activeBanks.filter((bank) =>
    isValidBankDetails(bank)
  );
  if (validBankAccounts.length === 0) {
    throw new AppError(
      "Valid, verified withdrawal bank account details are required before requesting a withdrawal.",
      400
    );
  }

  // 3. Sufficient available wallet balance
  const pendingAggPre = await prisma.vendorWithdrawal.aggregate({
    where: {
      vendorId,
      status: { in: ["PENDING_ADMIN_PAYMENT", "PAYMENT_SENT_BY_ADMIN"] },
    },
    _sum: { amount: true },
  });
  const pendingReservedPre = Number(pendingAggPre._sum.amount ?? 0);
  const availableCommission = Number(
    Math.max(
      0,
      (Number(wallet.commissionBalance) || 0) - pendingReservedPre
    ).toFixed(2)
  );
  if (availableCommission < numAmount) {
    throw new AppError(
      `Insufficient available wallet balance after pending withdrawals. Available: ₹${availableCommission.toLocaleString("en-IN")}, Requested: ₹${numAmount.toLocaleString("en-IN")}`,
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
      if (!isValidBankDetails(bank)) {
        throw new AppError(
          "Selected bank account has incomplete or invalid bank/IFSC details",
          400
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
    if (
      !isValidBankDetails({
        bankName,
        accountNumber,
        ifscCode,
        accountHolderName,
      })
    ) {
      throw new AppError(
        "Please provide valid bank details (valid account number and IFSC/routing code).",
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
  const { withdrawal, outboxKeys } = await runTransaction(async (trx) => {
    const lockedWallet = await trx.vendorWallet.update({
      where: { id: wallet.id },
      data: { updatedAt: new Date() },
    });
    const pendingAgg = await trx.vendorWithdrawal.aggregate({
      where: {
        vendorId,
        status: { in: ["PENDING_ADMIN_PAYMENT", "PAYMENT_SENT_BY_ADMIN"] },
      },
      _sum: { amount: true },
    });
    const pendingReserved = Number(pendingAgg._sum.amount ?? 0);
    const liveAvailable = Number(
      Math.max(
        0,
        (Number(lockedWallet.commissionBalance) || 0) - pendingReserved
      ).toFixed(2)
    );
    if (liveAvailable < numAmount) {
      throw new AppError(
        `Insufficient available commission balance after pending withdrawals. Available: ₹${liveAvailable.toLocaleString("en-IN")}, Requested: ₹${numAmount.toLocaleString("en-IN")}`,
        400
      );
    }

    const created = await trx.vendorWithdrawal.create({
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

    const keys = await enqueueOutboxNotifications(trx, [
      {
        ownerRole: "vendor",
        userId: vendorId,
        category: "withdrawal",
        type: "withdrawal_submitted",
        title: "Withdrawal Request Submitted",
        body: `Your withdrawal request ${created.withdrawalId} of ₹${numAmount.toLocaleString("en-IN")} has been submitted and is awaiting admin review.`,
        screen: "/Screens/vendor/withdrawals",
        channelId: "withdrawals",
        priority: "high",
        relatedTransactionId: created.withdrawalId,
        idempotencyKey: `wth_submitted:${created.id}`,
        data: {
          withdrawalId: created.withdrawalId,
          amount: numAmount,
          destinationType: destType,
        },
      },
    ]);

    return { withdrawal: created, outboxKeys: keys };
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

  await Promise.all([
    recordVendorActivity({
      vendorId,
      actorId: vendorId,
      actorRole: "vendor",
      eventType: "WITHDRAWAL_REQUESTED",
      summary: `Commission withdrawal ${withdrawal.withdrawalId} requested for ₹${numAmount.toLocaleString("en-IN")}`,
      entityType: "VENDOR_WITHDRAWAL",
      entityId: withdrawal.id,
      newValue: { status: withdrawal.status, amount: numAmount, destinationType: destType },
      ipAddress,
    }),
    recordFinancialAudit({
      entityType: "VENDOR_WITHDRAWAL",
      entityId: withdrawal.id,
      referenceCode: withdrawal.withdrawalId,
      vendorId,
      eventType: "VENDOR_WITHDRAWAL_REQUESTED",
      financialStatus: "REQUESTED",
      requestedAmount: numAmount,
      paymentMethod: destType,
      actorId: vendorId,
      actorRole: "vendor",
      newState: { status: withdrawal.status, amount: numAmount },
      ipAddress,
    }),
  ]);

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
  void flushNotificationOutboxByKeys(outboxKeys);
  void notifyActiveAdmins({
    category: "withdrawal",
    type: "vendor_withdrawal_requested",
    title: "New Vendor Withdrawal Request",
    body: `Withdrawal ${withdrawal.withdrawalId} requested for ₹${numAmount.toLocaleString("en-IN")}.`,
    screen: "/(vendor)/dashboard",
    channelId: "withdrawals",
    relatedTransactionId: withdrawal.withdrawalId,
    data: {
      withdrawalId: withdrawal.withdrawalId,
      vendorId,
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

export const getVendorWithdrawalEligibilityReport = async (vendorId: string) => {
  const [tierElig, vendor, wallet, pendingAgg, bankAccounts] = await Promise.all([
    getVendorWithdrawalEligibilitySummary(vendorId),
    prisma.vendor.findUnique({
      where: { id: vendorId },
      select: {
        id: true,
        isActive: true,
        isEmailVerified: true,
        verificationStatus: true,
        currentTierDisplayName: true,
        silverVAchievementCount: true,
        isWithdrawalEligible: true,
        withdrawalUnlockedAt: true,
      },
    }),
    getOrCreateVendorWallet(vendorId),
    prisma.vendorWithdrawal.aggregate({
      where: {
        vendorId,
        status: { in: ["PENDING_ADMIN_PAYMENT", "PAYMENT_SENT_BY_ADMIN"] },
      },
      _sum: { amount: true },
    }),
    prisma.vendorBankAccount.findMany({
      where: { vendorId, isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    }),
  ]);

  if (!vendor) {
    throw new AppError("Vendor account not found", 404);
  }

  const pendingReservedAmount = Number(pendingAgg._sum.amount ?? 0);
  const commissionBalance = Number(wallet.commissionBalance) || 0;
  const availableWalletBalance = Number(
    Math.max(0, commissionBalance - pendingReservedAmount).toFixed(2)
  );
  const validBankAccounts = bankAccounts.filter((b) => isValidBankDetails(b));
  const isVendorVerified = vendor.verificationStatus === "approved";
  const isAccountActive = Boolean(vendor.isActive && vendor.isEmailVerified);
  const hasVerifiedBankAccount =
    isVendorVerified && validBankAccounts.length > 0;
  const defaultBankAccount =
    validBankAccounts.find((b) => b.isDefault) || validBankAccounts[0] || null;

  const canSubmitWithdrawal =
    tierElig.isWithdrawalEligible &&
    isAccountActive &&
    hasVerifiedBankAccount &&
    availableWalletBalance >= MIN_WITHDRAWAL_AMOUNT;

  const eligibleWithdrawalAmount =
    tierElig.isWithdrawalEligible &&
    isAccountActive &&
    hasVerifiedBankAccount &&
    availableWalletBalance >= MIN_WITHDRAWAL_AMOUNT
      ? availableWalletBalance
      : 0;

  let statusMessage = tierElig.eligibilityBannerMessage;
  if (!isAccountActive) {
    statusMessage =
      "Your vendor account must be active and authorized to request withdrawals.";
  } else if (!tierElig.isWithdrawalEligible) {
    statusMessage =
      tierElig.silverVAchievementCount === 1
        ? "Complete one more Silver V Tier achievement to unlock withdrawals."
        : "Achieve Silver V Tier at least 2 times in your lifetime to unlock withdrawals (minimum ₹25,000).";
  } else if (!hasVerifiedBankAccount) {
    statusMessage =
      "Your withdrawal eligibility is unlocked. Verify KYC & add a valid bank account; minimum withdrawal amount is ₹25,000.";
  } else {
    statusMessage =
      "Your withdrawal eligibility is unlocked. Minimum withdrawal amount is ₹25,000, subject to available wallet balance.";
  }

  return {
    silverVAchievementCount: tierElig.silverVAchievementCount,
    requiredAchievements: REQUIRED_SILVER_V_ACHIEVEMENTS,
    remainingAchievements: tierElig.remainingAchievements,
    isWithdrawalEligible: tierElig.isWithdrawalEligible,
    withdrawalUnlockedAt: tierElig.withdrawalUnlockedAt,
    eligibilityStatusLabel: tierElig.eligibilityStatusLabel,
    statusMessage,
    minWithdrawalAmount: MIN_WITHDRAWAL_AMOUNT,
    commissionBalance,
    pendingReservedAmount,
    availableWalletBalance,
    eligibleWithdrawalAmount,
    isAccountActive,
    isVendorVerified,
    hasVerifiedBankAccount,
    canSubmitWithdrawal,
    defaultBankAccount,
    verifiedBankAccounts: validBankAccounts,
    achievements: tierElig.achievements,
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

  const [withdrawals, total, wallet, eligibility] = await Promise.all([
    prisma.vendorWithdrawal.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.vendorWithdrawal.count({ where }),
    getOrCreateVendorWallet(vendorId),
    getVendorWithdrawalEligibilityReport(vendorId),
  ]);

  return {
    withdrawals,
    summary: {
      commissionBalance: wallet.commissionBalance,
      totalCommissionEarned: wallet.totalCommissionEarned,
      totalWithdrawn: wallet.totalWithdrawn,
      minWithdrawalLimit: MIN_WITHDRAWAL_AMOUNT,
      minWithdrawalAmount: MIN_WITHDRAWAL_AMOUNT,
      availableWalletBalance: eligibility.availableWalletBalance,
      pendingReservedAmount: eligibility.pendingReservedAmount,
      eligibleWithdrawalAmount: eligibility.eligibleWithdrawalAmount,
      silverVAchievementCount: eligibility.silverVAchievementCount,
      requiredAchievements: eligibility.requiredAchievements,
      isWithdrawalEligible: eligibility.isWithdrawalEligible,
      withdrawalUnlockedAt: eligibility.withdrawalUnlockedAt,
      hasVerifiedBankAccount: eligibility.hasVerifiedBankAccount,
      isVendorVerified: eligibility.isVendorVerified,
      canSubmitWithdrawal: eligibility.canSubmitWithdrawal,
      statusMessage: eligibility.statusMessage,
    },
    eligibility,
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
          verificationStatus: true,
          isActive: true,
          currentTierDisplayName: true,
          silverVAchievementCount: true,
          isWithdrawalEligible: true,
          withdrawalUnlockedAt: true,
          bankAccounts: {
            where: { isActive: true },
            orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
          },
          financialWallet: {
            select: {
              commissionBalance: true,
              totalWithdrawn: true,
              balance: true,
            },
          },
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
            verificationStatus: true,
            isActive: true,
            currentTierDisplayName: true,
            silverVAchievementCount: true,
            isWithdrawalEligible: true,
            withdrawalUnlockedAt: true,
            bankAccounts: {
              where: { isActive: true },
              orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
              take: 3,
            },
            financialWallet: {
              select: {
                commissionBalance: true,
                totalWithdrawn: true,
                balance: true,
              },
            },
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

  const vendorIds = Array.from(new Set(withdrawals.map((w) => w.vendorId)));
  const pendingGrouped =
    vendorIds.length > 0
      ? await prisma.vendorWithdrawal.groupBy({
          by: ["vendorId"],
          where: {
            vendorId: { in: vendorIds },
            status: { in: ["PENDING_ADMIN_PAYMENT", "PAYMENT_SENT_BY_ADMIN"] },
          },
          _sum: { amount: true },
        })
      : [];
  const pendingMap = new Map(
    pendingGrouped.map((p) => [p.vendorId, Number(p._sum.amount ?? 0)])
  );

  const enrichedWithdrawals = withdrawals.map((w) => {
    const commissionBalance = Number(
      w.vendor?.financialWallet?.commissionBalance ?? 0
    );
    const pendingReserved = pendingMap.get(w.vendorId) ?? 0;
    const availableBalanceAfterPending = Number(
      Math.max(0, commissionBalance - pendingReserved).toFixed(2)
    );
    return {
      ...w,
      vendorAvailableBalance: availableBalanceAfterPending,
      vendorCommissionBalance: commissionBalance,
      vendorSilverVAchievementCount: w.vendor?.silverVAchievementCount ?? 0,
      vendorIsWithdrawalEligible: Boolean(w.vendor?.isWithdrawalEligible),
    };
  });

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
    withdrawals: enrichedWithdrawals,
    stats,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const adminRejectWithdrawal = async ({
  withdrawalId,
  adminId,
  rejectionReason = "",
  ipAddress = null,
}: {
  withdrawalId: string;
  adminId: string;
  rejectionReason?: string;
  ipAddress?: string | null;
}) => {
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
    throw new AppError("This withdrawal has already been rejected", 400);
  }

  const reason =
    String(rejectionReason ?? "").trim() ||
    "Withdrawal request rejected by Super Admin";
  const previousAdminDetails =
    (existing.adminPaymentDetails as Record<string, unknown> | null) ?? {};

  const rejectUpdate = await prisma.vendorWithdrawal.updateMany({
    where: {
      id: existing.id,
      status: { in: ["PENDING_ADMIN_PAYMENT", "PAYMENT_SENT_BY_ADMIN"] },
    },
    data: {
      status: "REJECTED",
      adminPaymentDetails: {
        ...previousAdminDetails,
        rejectedAt: new Date().toISOString(),
        rejectedBy: adminId,
        rejectionReason: reason,
      },
    },
  });
  if (rejectUpdate.count !== 1) {
    throw new AppError("This withdrawal has already been processed", 409);
  }

  const updated = await prisma.vendorWithdrawal.findUniqueOrThrow({
    where: { id: existing.id },
    include: {
      vendor: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          mobileNumber: true,
          silverVAchievementCount: true,
          isWithdrawalEligible: true,
        },
      },
    },
  });

  await logAction({
    actor: adminId,
    actorRole: "super_admin",
    action: "ADMIN_WITHDRAWAL_REJECTED",
    targetType: "VendorWithdrawal",
    targetId: updated.id,
    metadata: {
      withdrawalId: updated.withdrawalId,
      vendorId: updated.vendorId,
      amount: updated.amount,
      rejectionReason: reason,
    },
    ipAddress,
  });

  await Promise.all([
    recordVendorActivity({
      vendorId: updated.vendorId,
      actorId: adminId,
      actorRole: "super_admin",
      eventType: "WITHDRAWAL_ADMIN_REJECTED",
      summary: `Withdrawal ${updated.withdrawalId} rejected by Admin: ${reason}`,
      entityType: "VENDOR_WITHDRAWAL",
      entityId: updated.id,
      newValue: { status: updated.status, rejectionReason: reason },
      ipAddress,
    }),
    recordFinancialAudit({
      entityType: "VENDOR_WITHDRAWAL",
      entityId: updated.id,
      referenceCode: updated.withdrawalId,
      vendorId: updated.vendorId,
      eventType: "ADMIN_WITHDRAWAL_REJECTED",
      financialStatus: "REJECTED",
      requestedAmount: updated.amount,
      reason,
      actorId: adminId,
      actorRole: "super_admin",
      previousState: { status: existing.status },
      newState: { status: updated.status, reason },
      ipAddress,
    }),
  ]);

  emitRealtimeEvent({
    event: "withdrawal:updated",
    vendorId: updated.vendorId,
    payload: {
      scope: "vendor",
      action: "rejected_by_admin",
      withdrawalId: updated.withdrawalId,
      status: updated.status,
    },
  });

  void sendNotificationToUser({
    ownerRole: "vendor",
    userId: updated.vendorId,
    category: "withdrawal",
    type: "withdrawal_rejected",
    title: "Withdrawal Request Rejected",
    body: `Your withdrawal request of ₹${updated.amount.toLocaleString("en-IN")} has been rejected. Reason: ${reason}.`,
    screen: "/Screens/vendor/withdrawals",
    channelId: "withdrawals",
    priority: "high",
    relatedTransactionId: updated.withdrawalId,
    idempotencyKey: `wth_admin_rejected:${updated.id}`,
    data: {
      withdrawalId: updated.withdrawalId,
      amount: updated.amount,
      rejectionReason: reason,
    },
  });

  return {
    success: true,
    message: "Withdrawal request rejected cleanly.",
    withdrawal: updated,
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

  const { updated, outboxKeys } = await runTransaction(async (trx) => {
    const upd = await trx.vendorWithdrawal.update({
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
      targetId: upd.id,
      metadata: {
        withdrawalId: upd.withdrawalId,
        vendorId: upd.vendorId,
        amount: upd.amount,
        transactionId: cleanTxId,
      },
      ipAddress,
      db: trx,
    });

    await recordVendorActivity({
      vendorId: upd.vendorId,
      actorId: adminId,
      actorRole: "super_admin",
      eventType: "WITHDRAWAL_PAYMENT_SENT",
      summary: `Withdrawal ${upd.withdrawalId} payout sent (₹${upd.amount.toLocaleString("en-IN")}, UTR: ${cleanTxId})`,
      entityType: "VENDOR_WITHDRAWAL",
      entityId: upd.id,
      attachmentUrl: paymentProof ?? null,
      newValue: { status: upd.status, transactionId: cleanTxId, paidAmount: existing.amount },
      ipAddress,
      db: trx,
    });

    await recordFinancialAudit({
      entityType: "VENDOR_WITHDRAWAL",
      entityId: upd.id,
      referenceCode: upd.withdrawalId,
      vendorId: upd.vendorId,
      eventType: "ADMIN_WITHDRAWAL_PAYMENT_SENT",
      financialStatus: "AWAITING_VENDOR_CONFIRMATION",
      requestedAmount: upd.amount,
      approvedAmount: upd.amount,
      executedAmount: existing.amount,
      paymentMethod: upd.destinationType,
      transactionReference: cleanTxId,
      proofUrl: paymentProof ?? (previousAdminDetails.paymentProof as string | null) ?? null,
      reason: adminNotes ? String(adminNotes).trim() : null,
      actorId: adminId,
      actorRole: "super_admin",
      previousState: { status: existing.status },
      newState: { status: upd.status, transactionId: cleanTxId },
      ipAddress,
      db: trx,
    });

    const keys = await enqueueOutboxNotifications(trx, [
      {
        ownerRole: "vendor",
        userId: upd.vendorId,
        category: "withdrawal",
        type: "withdrawal_approved",
        title: "Withdrawal Approved",
        body: `Your withdrawal request of ₹${upd.amount.toLocaleString("en-IN")} has been approved by the admin.`,
        screen: "/Screens/vendor/withdrawals",
        channelId: "withdrawals",
        priority: "high",
        relatedTransactionId: upd.withdrawalId,
        idempotencyKey: `wth_approved:${upd.id}`,
        data: {
          withdrawalId: upd.withdrawalId,
          amount: upd.amount,
          transactionId: cleanTxId,
        },
      },
      {
        ownerRole: "vendor",
        userId: upd.vendorId,
        category: "withdrawal",
        type: "withdrawal_processing",
        title: "Withdrawal Processing",
        body: `Your withdrawal ${upd.withdrawalId} of ₹${upd.amount.toLocaleString("en-IN")} is being processed (UTR: ${cleanTxId}). Confirm receipt once payout arrives.`,
        screen: "/Screens/vendor/withdrawals",
        channelId: "withdrawals",
        priority: "high",
        relatedTransactionId: upd.withdrawalId,
        idempotencyKey: `wth_processing:${upd.id}`,
        data: {
          withdrawalId: upd.withdrawalId,
          amount: upd.amount,
          transactionId: cleanTxId,
        },
      },
    ]);

    return { updated: upd, outboxKeys: keys };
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
  void flushNotificationOutboxByKeys(outboxKeys);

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

    const settledAt = new Date();
    const claim = await trx.vendorWithdrawal.updateMany({
      where: {
        id: withdrawal.id,
        vendorId,
        status: "PAYMENT_SENT_BY_ADMIN",
      },
      data: {
        status: "APPROVED",
        vendorConfirmation: {
          isApproved: true,
          confirmedAt: settledAt.toISOString(),
          rejectionReason: null,
        },
      },
    });
    if (claim.count !== 1) {
      throw new AppError(
        "This withdrawal has already been processed",
        409
      );
    }

    const amount = Number(withdrawal.amount);
    const wallet = await getOrCreateVendorWallet(vendorId, trx);
    const commissionBalanceBefore = wallet.commissionBalance;
    const totalWithdrawnBefore = wallet.totalWithdrawn;

    const debitedWallet = await trx.vendorWallet.updateMany({
      where: {
        id: wallet.id,
        commissionBalance: { gte: amount },
      },
      data: {
        commissionBalance: { decrement: amount },
        totalWithdrawn: { increment: amount },
      },
    });
    if (debitedWallet.count !== 1) {
      throw new AppError(
        `Insufficient commission balance during settlement. Required: ₹${amount}, Available: ₹${commissionBalanceBefore}`,
        400
      );
    }

    const updatedWallet = await trx.vendorWallet.findUniqueOrThrow({
      where: { id: wallet.id },
    });

    const adminDetails =
      (withdrawal.adminPaymentDetails as Record<string, unknown> | null) ?? {};
    const utrRef = String(adminDetails.transactionId || withdrawal.withdrawalId);

    const wtxRecord = await trx.walletTransaction.create({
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

    const updatedWithdrawal = await trx.vendorWithdrawal.update({
      where: { id: withdrawal.id },
      data: {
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

    await recordVendorActivity({
      vendorId,
      actorId: vendorId,
      actorRole: "vendor",
      eventType: "WITHDRAWAL_CONFIRMED_SETTLED",
      summary: `Confirmed receipt & settled withdrawal ${withdrawal.withdrawalId} (₹${amount.toLocaleString("en-IN")})`,
      entityType: "VENDOR_WITHDRAWAL",
      entityId: withdrawal.id,
      newValue: {
        status: "COMPLETED",
        commissionBalanceAfter: updatedWallet.commissionBalance,
      },
      ipAddress,
      db: trx,
    });

    await recordFinancialAudit({
      entityType: "VENDOR_WITHDRAWAL",
      entityId: withdrawal.id,
      referenceCode: withdrawal.withdrawalId,
      vendorId,
      eventType: "VENDOR_CONFIRMED_WITHDRAWAL_RECEIPT",
      financialStatus: "RECONCILIATION_COMPLETE",
      requestedAmount: amount,
      executedAmount: amount,
      transactionReference:
        typeof adminDetails.transactionId === "string"
          ? adminDetails.transactionId
          : null,
      actorId: vendorId,
      actorRole: "vendor",
      newState: { status: "COMPLETED", settledAt: settledAt.toISOString() },
      ipAddress,
      db: trx,
    });

    const outboxKeys = await enqueueOutboxNotifications(trx, [
      {
        ownerRole: "vendor",
        userId: vendorId,
        category: "withdrawal",
        type: "withdrawal_completed",
        title: "Withdrawal Completed",
        body: `Your withdrawal ${withdrawal.withdrawalId} of ₹${amount.toLocaleString("en-IN")} has been completed and settled.`,
        screen: "/Screens/vendor/withdrawals",
        channelId: "withdrawals",
        priority: "high",
        relatedTransactionId: withdrawal.withdrawalId,
        idempotencyKey: `wth_completed:${withdrawal.id}`,
        data: {
          withdrawalId: withdrawal.withdrawalId,
          amount,
          commissionBalance: updatedWallet.commissionBalance,
        },
      },
      {
        ownerRole: "vendor",
        userId: vendorId,
        category: "wallet",
        type: "wallet_debited",
        title: "Amount Debited",
        body: `₹${amount.toLocaleString("en-IN")} has been debited from your wallet. Available balance: ₹${updatedWallet.commissionBalance.toLocaleString("en-IN")}. Ref: ${wtxRecord.transactionNumber} (${withdrawal.withdrawalId}).`,
        screen: "/(vendor)/statement",
        channelId: "payments",
        priority: "high",
        relatedTransactionId: wtxRecord.transactionNumber,
        idempotencyKey: `wth_debit:${withdrawal.id}`,
        data: {
          amount,
          balance: updatedWallet.commissionBalance,
          transactionNumber: wtxRecord.transactionNumber,
          withdrawalId: withdrawal.withdrawalId,
        },
      },
    ]);

    return {
      success: true,
      message:
        "Withdrawal confirmed successfully! Commission deducted and total withdrawn updated.",
      outboxKeys,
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
  void flushNotificationOutboxByKeys(result.outboxKeys);

  return {
    success: result.success,
    message: result.message,
    data: result.data,
  };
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

  const rejectResult = await prisma.vendorWithdrawal.updateMany({
    where: {
      id: existing.id,
      vendorId,
      status: { notIn: ["APPROVED", "REJECTED"] },
    },
    data: {
      status: "REJECTED",
      vendorConfirmation: {
        isApproved: false,
        confirmedAt: new Date().toISOString(),
        rejectionReason: reason,
      },
    },
  });
  if (rejectResult.count !== 1) {
    throw new AppError("This withdrawal has already been processed", 409);
  }
  const updated = await prisma.vendorWithdrawal.findUniqueOrThrow({
    where: { id: existing.id },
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

  await Promise.all([
    recordVendorActivity({
      vendorId,
      actorId: vendorId,
      actorRole: "vendor",
      eventType: "WITHDRAWAL_RECEIPT_DISPUTED",
      summary: `Vendor disputed/rejected withdrawal ${updated.withdrawalId}: ${reason}`,
      entityType: "VENDOR_WITHDRAWAL",
      entityId: updated.id,
      newValue: { status: updated.status, rejectionReason: reason },
      ipAddress,
    }),
    recordFinancialAudit({
      entityType: "VENDOR_WITHDRAWAL",
      entityId: updated.id,
      referenceCode: updated.withdrawalId,
      vendorId,
      eventType: "VENDOR_WITHDRAWAL_DISPUTED",
      financialStatus: "CONFIRMATION_DISPUTED",
      requestedAmount: updated.amount,
      reason,
      actorId: vendorId,
      actorRole: "vendor",
      previousState: { status: existing.status },
      newState: { status: updated.status, rejectionReason: reason },
      ipAddress,
    }),
  ]);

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
  void sendNotificationToUser({
    ownerRole: "vendor",
    userId: vendorId,
    category: "withdrawal",
    type: "withdrawal_failed",
    title: "Withdrawal Failed",
    body: `Your withdrawal ${updated.withdrawalId} of ₹${updated.amount.toLocaleString("en-IN")} was marked failed/unconfirmed. Reason: ${reason}.`,
    screen: "/Screens/vendor/withdrawals",
    channelId: "withdrawals",
    priority: "high",
    relatedTransactionId: updated.withdrawalId,
    idempotencyKey: `wth_failed:${updated.id}`,
    data: {
      withdrawalId: updated.withdrawalId,
      amount: updated.amount,
      rejectionReason: reason,
    },
  });

  return {
    success: true,
    message:
      "Withdrawal marked as rejected. No commission balance was deducted.",
    withdrawal: updated,
  };
};
