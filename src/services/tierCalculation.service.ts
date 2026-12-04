import type { Prisma, VendorMonthlyTier, VendorTier } from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import { runTransaction } from "../utils/dbTransaction.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { logAction } from "./audit.service.js";
import { sendNotificationToUser } from "./pushNotification.service.js";
import { seedDefaultTiers } from "./tier.service.js";

export const REQUIRED_SILVER_V_ACHIEVEMENTS = 2;
export const SILVER_V_TIER_NAME = "Silver V";
export const DEFAULT_SILVER_V_MIN_TOP_UP = 200001;
export const DEFAULT_SILVER_V_ORDER_PRIORITY = 6;

export interface VendorSilverVAchievementItem {
  id: string;
  tierName: string;
  year: number;
  month: number;
  monthLabel: string | null;
  achievedTierName: string;
  totalMonthlyTopUp: number;
  achievedAt: Date;
  source: string;
  isVerified: boolean;
}

export interface VendorWithdrawalEligibilitySummary {
  silverVAchievementCount: number;
  requiredAchievements: number;
  remainingAchievements: number;
  isWithdrawalEligible: boolean;
  withdrawalUnlockedAt: Date | null;
  eligibilityStatusLabel: "UNLOCKED" | "IN_PROGRESS" | "LOCKED";
  eligibilityBannerMessage: string;
  achievements: VendorSilverVAchievementItem[];
}

const resolveSilverVThreshold = async (
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<{
  tierId: string | null;
  minTopUp: number;
  orderPriority: number;
}> => {
  await seedDefaultTiers();

  const silverV = await db.vendorTier.findFirst({
    where: {
      isActive: true,
      OR: [
        { name: SILVER_V_TIER_NAME },
        { displayName: SILVER_V_TIER_NAME },
        { divisionGroup: "Silver" },
      ],
    },
    orderBy: [{ orderPriority: "asc" }, { minTopUp: "asc" }],
    select: { id: true, minTopUp: true, orderPriority: true },
  });

  return {
    tierId: silverV?.id ?? null,
    minTopUp: silverV?.minTopUp ?? DEFAULT_SILVER_V_MIN_TOP_UP,
    orderPriority: silverV?.orderPriority ?? DEFAULT_SILVER_V_ORDER_PRIORITY,
  };
};

const syncVendorSilverVStateInDb = async (
  vendorId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<{
  silverVAchievementCount: number;
  isWithdrawalEligible: boolean;
  withdrawalUnlockedAt: Date | null;
  justUnlockedWithdrawal: boolean;
}> => {
  const [vendor, verifiedCount] = await Promise.all([
    db.vendor.findUnique({
      where: { id: vendorId },
      select: {
        silverVAchievementCount: true,
        isWithdrawalEligible: true,
        withdrawalUnlockedAt: true,
      },
    }),
    db.vendorTierAchievement.count({
      where: {
        vendorId,
        tierName: SILVER_V_TIER_NAME,
        isVerified: true,
      },
    }),
  ]);

  const previouslyEligible = Boolean(vendor?.isWithdrawalEligible);
  const nextEligible =
    previouslyEligible || verifiedCount >= REQUIRED_SILVER_V_ACHIEVEMENTS;
  const nextUnlockedAt =
    vendor?.withdrawalUnlockedAt ?? (nextEligible ? new Date() : null);
  const justUnlockedWithdrawal = !previouslyEligible && nextEligible;

  if (
    vendor &&
    (vendor.silverVAchievementCount !== verifiedCount ||
      vendor.isWithdrawalEligible !== nextEligible ||
      Boolean(vendor.withdrawalUnlockedAt) !== Boolean(nextUnlockedAt))
  ) {
    await db.vendor.update({
      where: { id: vendorId },
      data: {
        silverVAchievementCount: verifiedCount,
        isWithdrawalEligible: nextEligible,
        withdrawalUnlockedAt: nextUnlockedAt,
      },
    });
  }

  return {
    silverVAchievementCount: verifiedCount,
    isWithdrawalEligible: nextEligible,
    withdrawalUnlockedAt: nextUnlockedAt,
    justUnlockedWithdrawal,
  };
};

const recordVerifiedSilverVAchievementIfQualified = async ({
  vendorId,
  year,
  month,
  monthLabel,
  totalTopUp,
  matchedTier,
  source = "AUTO_TOPUP",
  db = prisma,
}: {
  vendorId: string;
  year: number;
  month: number;
  monthLabel: string;
  totalTopUp: number;
  matchedTier: VendorTier;
  source?: string;
  db?: Prisma.TransactionClient | typeof prisma;
}): Promise<{
  recordedNew: boolean;
  silverVAchievementCount: number;
  isWithdrawalEligible: boolean;
  justUnlockedWithdrawal: boolean;
}> => {
  const threshold = await resolveSilverVThreshold(db);
  const qualifies =
    Number(totalTopUp) >= threshold.minTopUp &&
    matchedTier.orderPriority >= threshold.orderPriority;

  let recordedNew = false;
  if (qualifies) {
    const insertResult = await db.vendorTierAchievement.createMany({
      data: [
        {
          vendorId,
          tierName: SILVER_V_TIER_NAME,
          year,
          month,
          monthLabel,
          achievedTierId: matchedTier.id,
          achievedTierName: matchedTier.displayName,
          totalMonthlyTopUp: Number(totalTopUp),
          source,
          isVerified: true,
        },
      ],
      skipDuplicates: true,
    });
    recordedNew = insertResult.count > 0;

    if (!recordedNew) {
      await db.vendorTierAchievement.updateMany({
        where: {
          vendorId,
          tierName: SILVER_V_TIER_NAME,
          year,
          month,
          totalMonthlyTopUp: { lt: Number(totalTopUp) },
        },
        data: {
          achievedTierId: matchedTier.id,
          achievedTierName: matchedTier.displayName,
          totalMonthlyTopUp: Number(totalTopUp),
        },
      });
    }
  }

  const synced = await syncVendorSilverVStateInDb(vendorId, db);
  return {
    recordedNew,
    silverVAchievementCount: synced.silverVAchievementCount,
    isWithdrawalEligible: synced.isWithdrawalEligible,
    justUnlockedWithdrawal: synced.justUnlockedWithdrawal,
  };
};

export const backfillVendorSilverVAchievements = async (
  vendorId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<void> => {
  const threshold = await resolveSilverVThreshold(db);
  const qualifyingMonths = await db.vendorMonthlyTier.findMany({
    where: {
      vendorId,
      totalTopUp: { gte: threshold.minTopUp },
    },
    orderBy: [{ year: "asc" }, { month: "asc" }],
  });

  if (qualifyingMonths.length > 0) {
    await db.vendorTierAchievement.createMany({
      data: qualifyingMonths.map((rec) => ({
        vendorId,
        tierName: SILVER_V_TIER_NAME,
        year: rec.year,
        month: rec.month,
        monthLabel: rec.monthLabel || getMonthLabel(rec.year, rec.month),
        achievedTierId: rec.currentTierId,
        achievedTierName: rec.currentTierDisplayName || rec.currentTierName,
        totalMonthlyTopUp: rec.totalTopUp,
        source: "BACKFILL",
        isVerified: true,
      })),
      skipDuplicates: true,
    });
  }

  await syncVendorSilverVStateInDb(vendorId, db);
};

export const getVendorWithdrawalEligibilitySummary = async (
  vendorId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<VendorWithdrawalEligibilitySummary> => {
  await backfillVendorSilverVAchievements(vendorId, db);

  const [vendor, achievements] = await Promise.all([
    db.vendor.findUnique({
      where: { id: vendorId },
      select: {
        silverVAchievementCount: true,
        isWithdrawalEligible: true,
        withdrawalUnlockedAt: true,
      },
    }),
    db.vendorTierAchievement.findMany({
      where: {
        vendorId,
        tierName: SILVER_V_TIER_NAME,
        isVerified: true,
      },
      orderBy: [{ year: "desc" }, { month: "desc" }, { achievedAt: "desc" }],
      select: {
        id: true,
        tierName: true,
        year: true,
        month: true,
        monthLabel: true,
        achievedTierName: true,
        totalMonthlyTopUp: true,
        achievedAt: true,
        source: true,
        isVerified: true,
      },
    }),
  ]);

  const count = Math.max(
    vendor?.silverVAchievementCount ?? 0,
    achievements.length
  );
  const isWithdrawalEligible =
    Boolean(vendor?.isWithdrawalEligible) ||
    count >= REQUIRED_SILVER_V_ACHIEVEMENTS;
  const remaining = Math.max(0, REQUIRED_SILVER_V_ACHIEVEMENTS - count);

  const eligibilityStatusLabel = isWithdrawalEligible
    ? "UNLOCKED"
    : count === 1
      ? "IN_PROGRESS"
      : "LOCKED";

  const eligibilityBannerMessage = isWithdrawalEligible
    ? "Your withdrawal eligibility is unlocked. Minimum withdrawal amount is ₹25,000, subject to available wallet balance."
    : count === 1
      ? "Complete one more Silver V Tier achievement to unlock withdrawals."
      : "Achieve Silver V Tier at least 2 times in your lifetime to unlock withdrawals (minimum ₹25,000).";

  return {
    silverVAchievementCount: count,
    requiredAchievements: REQUIRED_SILVER_V_ACHIEVEMENTS,
    remainingAchievements: remaining,
    isWithdrawalEligible,
    withdrawalUnlockedAt: vendor?.withdrawalUnlockedAt ?? null,
    eligibilityStatusLabel,
    eligibilityBannerMessage,
    achievements,
  };
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const getKolkataDate = (date = new Date()) => {
  const istMs = date.getTime() + 330 * 60 * 1000;
  const ist = new Date(istMs);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth() + 1,
    day: ist.getUTCDate(),
    hour: ist.getUTCHours(),
    minute: ist.getUTCMinutes(),
    second: ist.getUTCSeconds(),
  };
};

export const getMonthLabel = (year: number, month: number): string =>
  `${MONTH_NAMES[month - 1] || "Unknown"} ${year}`;

export const getMonthDateRange = (
  year: number,
  month: number
): { start: Date; end: Date } => {
  const istOffsetMs = 330 * 60 * 1000;
  const startUtc = Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - istOffsetMs;
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const endUtc = Date.UTC(nextYear, nextMonth - 1, 1, 0, 0, 0, 0) - istOffsetMs;

  return {
    start: new Date(startUtc),
    end: new Date(endUtc),
  };
};

export interface MatchedTierSummary {
  currentTier: VendorTier;
  nextTier: VendorTier | null;
  amountToNextTier: number;
  progressPercentage: number;
}

export const findMatchingTier = async (
  amount: number,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<MatchedTierSummary> => {
  await seedDefaultTiers();

  const tiers = await db.vendorTier.findMany({
    where: { isActive: true },
    orderBy: [{ orderPriority: "asc" }, { minTopUp: "asc" }],
  });

  if (tiers.length === 0) {
    throw new AppError("No active vendor tiers found", 500);
  }

  const numericAmount = Math.max(0, Number(amount) || 0);
  let matchedIndex = tiers.findIndex(
    (t) => numericAmount >= t.minTopUp && numericAmount <= t.maxTopUp
  );

  if (matchedIndex === -1) {
    if (numericAmount > tiers[tiers.length - 1].maxTopUp) {
      matchedIndex = tiers.length - 1;
    } else {
      matchedIndex = 0;
    }
  }

  const currentTier = tiers[matchedIndex];
  const nextTier =
    matchedIndex + 1 < tiers.length ? tiers[matchedIndex + 1] : null;

  const amountToNextTier = nextTier
    ? Math.max(0, nextTier.minTopUp - numericAmount)
    : 0;

  let progressPercentage = 100;
  if (nextTier) {
    const span = nextTier.minTopUp - currentTier.minTopUp;
    if (span > 0) {
      const pct = ((numericAmount - currentTier.minTopUp) / span) * 100;
      progressPercentage = Math.min(
        100,
        Math.max(0, Number(pct.toFixed(2)))
      );
    }
  }

  return {
    currentTier,
    nextTier,
    amountToNextTier,
    progressPercentage,
  };
};

export const findTierByCommissionRate = async (
  rate: number,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<VendorTier> => {
  await seedDefaultTiers();

  const tiers = await db.vendorTier.findMany({
    where: { isActive: true },
    orderBy: [{ commissionRate: "asc" }, { orderPriority: "asc" }],
  });

  if (tiers.length === 0) {
    throw new AppError("No active vendor tiers found", 500);
  }

  const exact = tiers.find((t) => Math.abs(t.commissionRate - rate) < 0.0001);
  if (exact) return exact;

  let candidate = tiers[0];
  for (const tier of tiers) {
    if (tier.commissionRate <= rate) {
      candidate = tier;
    }
  }
  return candidate;
};

export const calculateMonthlyTopUpSum = async (
  vendorId: string,
  year: number,
  month: number,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<number> => {
  const { start, end } = getMonthDateRange(year, month);

  const [paymentAgg, walletAgg, approvedTopUps] = await Promise.all([
    db.paymentConfirmation.aggregate({
      where: {
        vendorId,
        status: "APPROVED",
        OR: [
          { verifiedAt: { gte: start, lt: end } },
          { createdAt: { gte: start, lt: end } },
          { transactionDate: { gte: start, lt: end } },
        ],
      },
      _sum: { amountPaid: true },
    }),
    db.walletTransaction.aggregate({
      where: {
        vendorId,
        transactionType: "CREDIT_TOPUP",
        createdAt: { gte: start, lt: end },
      },
      _sum: { amount: true },
    }),
    db.topUpRequest.findMany({
      where: {
        vendorId,
        status: { in: ["COMPLETED", "APPROVED"] },
        createdAt: { gte: start, lt: end },
      },
      select: { requestedAmount: true, adminResponse: true },
    }),
  ]);

  const pTotal = Number(paymentAgg._sum.amountPaid || 0);
  const wTotal = Number(walletAgg._sum.amount || 0);
  const tTotal = approvedTopUps.reduce((acc, req) => {
    const resp = req.adminResponse as { approvedAmount?: number } | null;
    const approved = Number(resp?.approvedAmount || 0);
    return acc + (approved > 0 ? approved : req.requestedAmount);
  }, 0);

  return Math.max(pTotal, wTotal, tTotal);
};

export const getOrCreateMonthlyRecord = async (
  vendorId: string,
  year: number,
  month: number,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<VendorMonthlyTier> => {
  const existing = await db.vendorMonthlyTier.findUnique({
    where: {
      vendorId_year_month: { vendorId, year, month },
    },
  });
  if (existing) return existing;

  const [vendor, defaultMatch] = await Promise.all([
    db.vendor.findUnique({ where: { id: vendorId } }),
    findMatchingTier(0, db),
  ]);

  const isManualVendor =
    vendor?.commissionMode === "MANUAL" &&
    vendor.manualCommissionRate !== null &&
    vendor.manualCommissionRate !== undefined;

  const baseTier = defaultMatch.currentTier;
  const nextTier = defaultMatch.nextTier;

  await db.vendorMonthlyTier.createMany({
    data: [
      {
        vendorId,
        year,
        month,
        monthLabel: getMonthLabel(year, month),
        totalTopUp: 0,
        currentTierId: isManualVendor ? vendor.currentTierId : baseTier.id,
        currentTierName: isManualVendor
          ? vendor.currentTierDisplayName || vendor.currentTier
          : baseTier.name,
        currentTierDisplayName: isManualVendor
          ? vendor.currentTierDisplayName || vendor.currentTier
          : baseTier.displayName,
        commissionMode: isManualVendor ? "MANUAL" : "AUTO",
        manualCommissionRate: isManualVendor ? vendor.manualCommissionRate : null,
        manualCommissionReason: isManualVendor ? vendor.manualCommissionReason : null,
        effectiveCommissionRate: isManualVendor
          ? vendor.effectiveCommissionRate
          : baseTier.commissionRate,
        nextTierId: nextTier?.id ?? null,
        nextTierName: nextTier?.displayName ?? null,
        amountToNextTier: nextTier ? nextTier.minTopUp : 0,
        progressPercentage: 0,
        isClosed: false,
      },
    ],
    skipDuplicates: true,
  });

  return db.vendorMonthlyTier.findUniqueOrThrow({
    where: { vendorId_year_month: { vendorId, year, month } },
  });
};

export const recalculateVendorMonthlyTier = async (
  vendorId: string,
  options: {
    topUpAmount?: number;
    reason?: string;
    db?: Prisma.TransactionClient | typeof prisma;
    targetYear?: number;
    targetMonth?: number;
  } = {}
): Promise<VendorMonthlyTier> => {
  const db = options.db ?? prisma;
  const nowIst = getKolkataDate();
  const year = options.targetYear ?? nowIst.year;
  const month = options.targetMonth ?? nowIst.month;
  const isCurrentActiveMonth = year === nowIst.year && month === nowIst.month;

  const monthlyRecord = await getOrCreateMonthlyRecord(vendorId, year, month, db);
  if (monthlyRecord.isClosed) {
    if (!isCurrentActiveMonth) {
      return monthlyRecord;
    }
  }

  const totalTopUp = await calculateMonthlyTopUpSum(vendorId, year, month, db);
  const { currentTier, nextTier, amountToNextTier, progressPercentage } =
    await findMatchingTier(totalTopUp, db);

  const isManual =
    monthlyRecord.commissionMode === "MANUAL" &&
    monthlyRecord.manualCommissionRate !== null;

  const previousTierId = monthlyRecord.currentTierId;
  const previousTierName = monthlyRecord.currentTierDisplayName;
  const previousCommission = monthlyRecord.effectiveCommissionRate;

  const nextTierIdToSave = isManual ? monthlyRecord.currentTierId : currentTier.id;
  const nextTierNameToSave = isManual
    ? monthlyRecord.currentTierDisplayName
    : currentTier.displayName;
  const nextCommissionToSave = isManual
    ? Number(monthlyRecord.manualCommissionRate)
    : currentTier.commissionRate;

  const updated = await db.vendorMonthlyTier.update({
    where: { id: monthlyRecord.id },
    data: {
      isClosed: false,
      closedAt: null,
      totalTopUp,
      currentTierId: nextTierIdToSave,
      currentTierName: isManual ? monthlyRecord.currentTierName : currentTier.name,
      currentTierDisplayName: nextTierNameToSave,
      effectiveCommissionRate: nextCommissionToSave,
      nextTierId: nextTier?.id ?? null,
      nextTierName: nextTier?.displayName ?? null,
      amountToNextTier,
      progressPercentage,
      lastUpdatedAt: new Date(),
    },
  });

  let createdMovementId: string | null = null;
  let isDowngrade = false;
  if (!isManual && previousTierId !== currentTier.id) {
    const previousTier = previousTierId
      ? await db.vendorTier.findUnique({
          where: { id: previousTierId },
          select: { orderPriority: true },
        })
      : null;
    isDowngrade = Boolean(
      previousTier && currentTier.orderPriority < previousTier.orderPriority
    );
    const movement = await db.tierMovementLog.create({
      data: {
        vendorId,
        year,
        month,
        previousTierId,
        previousTierName: previousTierName || "None",
        newTierId: currentTier.id,
        newTierName: currentTier.displayName,
        topUpAmountAtChange: Number(options.topUpAmount || 0),
        totalMonthlyTopUp: totalTopUp,
        previousCommission,
        newCommission: currentTier.commissionRate,
        reason: options.reason || "Top-up volume threshold reached",
      },
    });
    createdMovementId = movement.id;
  }

  const achievementState = await recordVerifiedSilverVAchievementIfQualified({
    vendorId,
    year,
    month,
    monthLabel: updated.monthLabel || getMonthLabel(year, month),
    totalTopUp,
    matchedTier: currentTier,
    source: "AUTO_TOPUP",
    db,
  });

  await db.vendor.update({
    where: { id: vendorId },
    data: {
      currentTierId: updated.currentTierId,
      currentTier: updated.currentTierDisplayName,
      currentTierName: updated.currentTierName,
      currentTierDisplayName: updated.currentTierDisplayName,
      commissionMode: updated.commissionMode,
      effectiveCommissionRate: updated.effectiveCommissionRate,
      silverVAchievementCount: achievementState.silverVAchievementCount,
      isWithdrawalEligible: achievementState.isWithdrawalEligible,
    },
  });

  if (achievementState.justUnlockedWithdrawal) {
    setImmediate(() => {
      void sendNotificationToUser({
        ownerRole: "vendor",
        userId: vendorId,
        category: "withdrawal",
        type: "silver_v_achievement_completed",
        title: "Silver V Achievement Completed (2/2)",
        body: "Congratulations! You achieved Silver V Tier twice in your lifetime. Withdrawal eligibility (min ₹25,000) is now permanently unlocked.",
        screen: "/Screens/vendor/withdrawals",
        channelId: "withdrawals",
        priority: "high",
        idempotencyKey: `silver_v_unlocked:${vendorId}`,
        data: {
          silverVAchievementCount: achievementState.silverVAchievementCount,
          isWithdrawalEligible: true,
        },
      });
    });
  } else if (
    achievementState.recordedNew &&
    achievementState.silverVAchievementCount === 1
  ) {
    setImmediate(() => {
      void sendNotificationToUser({
        ownerRole: "vendor",
        userId: vendorId,
        category: "tier",
        type: "silver_v_achievement_completed",
        title: "Silver V Achievement Completed (1/2)",
        body: "Complete one more Silver V Tier achievement to unlock withdrawals.",
        screen: "/Screens/vendor/withdrawals",
        channelId: "account_kyc",
        priority: "default",
        idempotencyKey: `silver_v_1:${vendorId}:${year}:${month}`,
        data: {
          silverVAchievementCount: 1,
          isWithdrawalEligible: false,
        },
      });
    });
  }

  if (!isManual && previousTierId !== currentTier.id) {
    const newDisplay = currentTier.displayName;
    const newRate = currentTier.commissionRate;
    setImmediate(() => {
      void sendNotificationToUser({
        ownerRole: "vendor",
        userId: vendorId,
        category: "tier",
        type: isDowngrade ? "tier_downgraded" : "tier_upgraded",
        title: isDowngrade
          ? `Tier Downgraded: ${newDisplay}`
          : `Tier Upgraded: ${newDisplay}`,
        body: isDowngrade
          ? `Your tier moved to ${newDisplay} (${newRate}% commission rate) based on ₹${totalTopUp.toLocaleString("en-IN")} monthly top-up volume.`
          : `Congratulations! You have been upgraded to ${newDisplay} (${newRate}% commission rate) based on ₹${totalTopUp.toLocaleString("en-IN")} monthly top-up volume.`,
        screen: "/Screens/vendor/tiers",
        channelId: "account_kyc",
        priority: "default",
        ...(createdMovementId
          ? { idempotencyKey: `tier_move:${createdMovementId}` }
          : {}),
        data: {
          previousTierName,
          newTierName: newDisplay,
          effectiveCommissionRate: newRate,
          totalMonthlyTopUp: totalTopUp,
          isDowngrade,
        },
      });
    });
  }

  return updated;
};

export const setManualCommission = async (
  vendorId: string,
  options: { commissionRate?: number; rate?: number; manualCommissionRate?: number; reason?: string },
  adminId?: string
) => {
  const numericRate = Number(
    options.commissionRate ?? options.rate ?? options.manualCommissionRate
  );
  if (!Number.isFinite(numericRate) || numericRate < 0 || numericRate > 100) {
    throw new AppError("commissionRate must be between 0 and 100", 400);
  }

  const vendor = await prisma.vendor.findUnique({ where: { id: vendorId } });
  if (!vendor) {
    throw new AppError("Vendor not found", 404);
  }

  const reason = options.reason?.trim() || "Manual admin commission override";
  const matchedTier = await findTierByCommissionRate(numericRate);
  const { year, month } = getKolkataDate();

  const result = await runTransaction(async (tx) => {
    const monthly = await getOrCreateMonthlyRecord(vendorId, year, month, tx);
    const totalTopUp = await calculateMonthlyTopUpSum(vendorId, year, month, tx);
    const prevTierId = monthly.currentTierId;
    const prevTierName = monthly.currentTierDisplayName;
    const prevRate = monthly.effectiveCommissionRate;

    await tx.vendorMonthlyTier.update({
      where: { id: monthly.id },
      data: {
        totalTopUp,
        commissionMode: "MANUAL",
        manualCommissionRate: numericRate,
        manualCommissionReason: reason,
        manualCommissionAssignedBy: adminId || null,
        manualCommissionAssignedAt: new Date(),
        effectiveCommissionRate: numericRate,
        currentTierId: matchedTier.id,
        currentTierName: matchedTier.name,
        currentTierDisplayName: matchedTier.displayName,
        lastUpdatedAt: new Date(),
      },
    });

    await tx.vendor.update({
      where: { id: vendorId },
      data: {
        commissionMode: "MANUAL",
        manualCommissionRate: numericRate,
        manualCommissionReason: reason,
        effectiveCommissionRate: numericRate,
        currentTierId: matchedTier.id,
        currentTier: matchedTier.displayName,
        currentTierName: matchedTier.name,
        currentTierDisplayName: matchedTier.displayName,
      },
    });

    if (prevTierId !== matchedTier.id) {
      await tx.tierMovementLog.create({
        data: {
          vendorId,
          year,
          month,
          previousTierId: prevTierId,
          previousTierName: prevTierName || "None",
          newTierId: matchedTier.id,
          newTierName: matchedTier.displayName,
          totalMonthlyTopUp: totalTopUp,
          previousCommission: prevRate,
          newCommission: numericRate,
          reason: `Manual Commission Override: ${reason}`,
        },
      });
    }

    await logAction({
      actor: adminId || "system",
      actorRole: adminId ? "super_admin" : "system",
      action: "MANUAL_COMMISSION_ASSIGNED",
      targetType: "Vendor",
      targetId: vendorId,
      metadata: {
        commissionRate: numericRate,
        reason,
        tierDisplayName: matchedTier.displayName,
      },
      db: tx,
    });

    return {
      commissionMode: "MANUAL" as const,
      effectiveCommissionRate: numericRate,
      manualCommissionRate: numericRate,
      manualCommissionReason: reason,
      currentTierId: matchedTier.id,
      currentTierName: matchedTier.name,
      currentTierDisplayName: matchedTier.displayName,
    };
  });

  emitRealtimeEvent({
    event: "tier:updated",
    vendorId,
    payload: {
      action: "manual_commission_set",
      effectiveCommissionRate: result.effectiveCommissionRate,
      currentTierDisplayName: result.currentTierDisplayName,
    },
  });
  emitRealtimeEvent({
    event: "vendor:updated",
    vendorId,
    payload: {
      action: "manual_commission_set",
    },
  });
  void sendNotificationToUser({
    ownerRole: "vendor",
    userId: vendorId,
    category: "tier",
    type: "manual_commission_set",
    title: "Commission Rate Updated",
    body: `Admin set your effective commission rate to ${result.effectiveCommissionRate}% (${result.currentTierDisplayName}).`,
    screen: "/Screens/vendor/tiers",
    channelId: "account_kyc",
    priority: "high",
    data: {
      effectiveCommissionRate: result.effectiveCommissionRate,
      tierDisplayName: result.currentTierDisplayName,
    },
  });

  return result;
};

export const removeManualCommission = async (
  vendorId: string,
  adminId?: string
) => {
  const vendor = await prisma.vendor.findUnique({ where: { id: vendorId } });
  if (!vendor) {
    throw new AppError("Vendor not found", 404);
  }

  const { year, month } = getKolkataDate();

  const result = await runTransaction(async (tx) => {
    const monthly = await getOrCreateMonthlyRecord(vendorId, year, month, tx);
    const totalTopUp = await calculateMonthlyTopUpSum(vendorId, year, month, tx);
    const { currentTier, nextTier, amountToNextTier, progressPercentage } =
      await findMatchingTier(totalTopUp, tx);

    const prevTierId = monthly.currentTierId;
    const prevTierName = monthly.currentTierDisplayName;
    const prevRate = monthly.effectiveCommissionRate;

    await tx.vendorMonthlyTier.update({
      where: { id: monthly.id },
      data: {
        totalTopUp,
        commissionMode: "AUTO",
        manualCommissionRate: null,
        manualCommissionReason: null,
        manualCommissionAssignedBy: null,
        manualCommissionAssignedAt: null,
        effectiveCommissionRate: currentTier.commissionRate,
        currentTierId: currentTier.id,
        currentTierName: currentTier.name,
        currentTierDisplayName: currentTier.displayName,
        nextTierId: nextTier?.id ?? null,
        nextTierName: nextTier?.displayName ?? null,
        amountToNextTier,
        progressPercentage,
        lastUpdatedAt: new Date(),
      },
    });

    await tx.vendor.update({
      where: { id: vendorId },
      data: {
        commissionMode: "AUTO",
        manualCommissionRate: null,
        manualCommissionReason: null,
        effectiveCommissionRate: currentTier.commissionRate,
        currentTierId: currentTier.id,
        currentTier: currentTier.displayName,
        currentTierName: currentTier.name,
        currentTierDisplayName: currentTier.displayName,
      },
    });

    if (prevTierId !== currentTier.id) {
      await tx.tierMovementLog.create({
        data: {
          vendorId,
          year,
          month,
          previousTierId: prevTierId,
          previousTierName: prevTierName || "None",
          newTierId: currentTier.id,
          newTierName: currentTier.displayName,
          totalMonthlyTopUp: totalTopUp,
          previousCommission: prevRate,
          newCommission: currentTier.commissionRate,
          reason: "Reverted to automatic monthly tier commission",
        },
      });
    }

    await logAction({
      actor: adminId || "system",
      actorRole: adminId ? "super_admin" : "system",
      action: "MANUAL_COMMISSION_REMOVED",
      targetType: "Vendor",
      targetId: vendorId,
      metadata: {
        restoredTier: currentTier.displayName,
        effectiveCommissionRate: currentTier.commissionRate,
      },
      db: tx,
    });

    return {
      commissionMode: "AUTO" as const,
      effectiveCommissionRate: currentTier.commissionRate,
      currentTierId: currentTier.id,
      currentTierName: currentTier.name,
      currentTierDisplayName: currentTier.displayName,
    };
  });

  emitRealtimeEvent({
    event: "tier:updated",
    vendorId,
    payload: {
      action: "manual_commission_removed",
      effectiveCommissionRate: result.effectiveCommissionRate,
      currentTierDisplayName: result.currentTierDisplayName,
    },
  });
  emitRealtimeEvent({
    event: "vendor:updated",
    vendorId,
    payload: {
      action: "manual_commission_removed",
    },
  });
  void sendNotificationToUser({
    ownerRole: "vendor",
    userId: vendorId,
    category: "tier",
    type: "manual_commission_removed",
    title: "Tier Commission Mode Updated",
    body: `Your commission reverted to automatic monthly tier: ${result.currentTierDisplayName} (${result.effectiveCommissionRate}%).`,
    screen: "/Screens/vendor/tiers",
    channelId: "account_kyc",
    priority: "default",
    data: {
      effectiveCommissionRate: result.effectiveCommissionRate,
      tierDisplayName: result.currentTierDisplayName,
    },
  });

  return result;
};

export const getVendorEffectiveCommission = async (
  vendorId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<{
  tierName: string;
  commissionPercentage: number;
  commissionMode: "AUTO" | "MANUAL";
  isManual: boolean;
}> => {
  const { year, month } = getKolkataDate();
  const monthly = await db.vendorMonthlyTier.findUnique({
    where: { vendorId_year_month: { vendorId, year, month } },
  });

  if (monthly) {
    return {
      tierName: monthly.currentTierDisplayName,
      commissionPercentage: monthly.effectiveCommissionRate,
      commissionMode: monthly.commissionMode,
      isManual: monthly.commissionMode === "MANUAL",
    };
  }

  const vendor = await db.vendor.findUnique({
    where: { id: vendorId },
    select: {
      currentTierDisplayName: true,
      currentTier: true,
      effectiveCommissionRate: true,
      commissionMode: true,
    },
  });

  return {
    tierName: vendor?.currentTierDisplayName || vendor?.currentTier || "Bronze V",
    commissionPercentage: vendor?.effectiveCommissionRate ?? 1.0,
    commissionMode: vendor?.commissionMode ?? "AUTO",
    isManual: vendor?.commissionMode === "MANUAL",
  };
};

export const getVendorProgressSummary = async (vendorId: string) => {
  const monthlyRecord = await recalculateVendorMonthlyTier(vendorId);
  const [currentTierObj, nextTierObj, eligibility] = await Promise.all([
    monthlyRecord.currentTierId
      ? prisma.vendorTier.findUnique({ where: { id: monthlyRecord.currentTierId } })
      : null,
    monthlyRecord.nextTierId
      ? prisma.vendorTier.findUnique({ where: { id: monthlyRecord.nextTierId } })
      : null,
    getVendorWithdrawalEligibilitySummary(vendorId),
  ]);

  const isMaxTier =
    !monthlyRecord.nextTierId || monthlyRecord.currentTierDisplayName === "Ace";

  return {
    vendorId: monthlyRecord.vendorId,
    year: monthlyRecord.year,
    month: monthlyRecord.month,
    monthLabel: monthlyRecord.monthLabel || getMonthLabel(monthlyRecord.year, monthlyRecord.month),
    totalMonthlyTopUp: monthlyRecord.totalTopUp,
    currentTier: currentTierObj ?? {
      id: monthlyRecord.currentTierId,
      name: monthlyRecord.currentTierName,
      displayName: monthlyRecord.currentTierDisplayName,
      commissionRate: monthlyRecord.effectiveCommissionRate,
    },
    currentTierName: monthlyRecord.currentTierDisplayName,
    nextTier: nextTierObj ?? null,
    nextTierName: monthlyRecord.nextTierName,
    amountToNextTier: monthlyRecord.amountToNextTier,
    progressPercentage: monthlyRecord.progressPercentage,
    isMaxTier,
    commissionMode: monthlyRecord.commissionMode,
    effectiveCommissionRate: monthlyRecord.effectiveCommissionRate,
    manualCommissionRate: monthlyRecord.manualCommissionRate,
    manualCommissionReason: monthlyRecord.manualCommissionReason,
    commission: {
      mode: monthlyRecord.commissionMode,
      effectiveRate: monthlyRecord.effectiveCommissionRate,
      manualRate: monthlyRecord.manualCommissionRate,
    },
    silverVAchievementCount: eligibility.silverVAchievementCount,
    requiredSilverVAchievements: eligibility.requiredAchievements,
    isWithdrawalEligible: eligibility.isWithdrawalEligible,
    withdrawalUnlockedAt: eligibility.withdrawalUnlockedAt,
    withdrawalEligibility: eligibility,
    lastUpdatedAt: monthlyRecord.lastUpdatedAt,
  };
};

export const finalizeMonthlyCycle = async (
  year: number,
  month: number
): Promise<{
  year: number;
  month: number;
  monthLabel: string;
  closedCount: number;
  totalCycleVolume: number;
}> => {
  const activeVendors = await prisma.vendor.findMany({
    where: { isActive: true },
    select: { id: true },
  });

  let closedCount = 0;
  let totalCycleVolume = 0;

  for (const v of activeVendors) {
    const rec = await getOrCreateMonthlyRecord(v.id, year, month);
    const monthVolume = await calculateMonthlyTopUpSum(v.id, year, month);
    totalCycleVolume += monthVolume;

    const { currentTier } = await findMatchingTier(monthVolume);
    await recordVerifiedSilverVAchievementIfQualified({
      vendorId: v.id,
      year,
      month,
      monthLabel: rec.monthLabel || getMonthLabel(year, month),
      totalTopUp: monthVolume,
      matchedTier: currentTier,
      source: "MONTHLY_CYCLE",
    });

    if (!rec.isClosed) {
      await prisma.vendorMonthlyTier.update({
        where: { id: rec.id },
        data: {
          totalTopUp: monthVolume,
          isClosed: true,
          closedAt: new Date(),
        },
      });
      closedCount += 1;
    }
  }

  return {
    year,
    month,
    monthLabel: getMonthLabel(year, month),
    closedCount,
    totalCycleVolume: Number(totalCycleVolume.toFixed(2)),
  };
};

export const getAdminMonthlyAnalytics = async (
  targetYear?: number,
  targetMonth?: number
) => {
  const nowIst = getKolkataDate();
  const year = targetYear ?? nowIst.year;
  const month = targetMonth ?? nowIst.month;

  const activeVendors = await prisma.vendor.findMany({
    where: { isActive: true },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      mobileNumber: true,
      verificationStatus: true,
    },
  });

  const records = await Promise.all(
    activeVendors.map(async (v) => {
      const rec = await recalculateVendorMonthlyTier(v.id, {
        targetYear: year,
        targetMonth: month,
      });
      return { vendor: v, record: rec };
    })
  );

  let totalMonthlyVolume = 0;
  const tierDistribution: Record<string, number> = {};
  const manualCommissionVendors: Array<Record<string, unknown>> = [];
  const closeToNextTier: Array<Record<string, unknown>> = [];

  for (const { vendor, record } of records) {
    totalMonthlyVolume += record.totalTopUp;
    tierDistribution[record.currentTierDisplayName] =
      (tierDistribution[record.currentTierDisplayName] || 0) + 1;

    if (record.commissionMode === "MANUAL") {
      manualCommissionVendors.push({
        vendorId: vendor.id,
        firstName: vendor.firstName,
        lastName: vendor.lastName,
        email: vendor.email,
        effectiveCommissionRate: record.effectiveCommissionRate,
        manualCommissionReason: record.manualCommissionReason,
        currentTierName: record.currentTierDisplayName,
      });
    }

    if (record.progressPercentage >= 70 && record.nextTierName) {
      closeToNextTier.push({
        vendorId: vendor.id,
        firstName: vendor.firstName,
        lastName: vendor.lastName,
        email: vendor.email,
        currentTierName: record.currentTierDisplayName,
        nextTierName: record.nextTierName,
        progressPercentage: record.progressPercentage,
        amountToNextTier: record.amountToNextTier,
        totalTopUp: record.totalTopUp,
      });
    }
  }

  const topVendors = [...records]
    .sort((a, b) => b.record.totalTopUp - a.record.totalTopUp)
    .slice(0, 10)
    .map(({ vendor, record }) => ({
      vendorId: vendor.id,
      firstName: vendor.firstName,
      lastName: vendor.lastName,
      email: vendor.email,
      totalTopUp: record.totalTopUp,
      currentTierName: record.currentTierDisplayName,
      effectiveCommissionRate: record.effectiveCommissionRate,
      commissionMode: record.commissionMode,
    }));

  const recentMovements = await prisma.tierMovementLog.findMany({
    where: { year, month },
    orderBy: { changedAt: "desc" },
    take: 15,
    include: {
      vendor: {
        select: { firstName: true, lastName: true, email: true },
      },
    },
  });

  return {
    year,
    month,
    monthLabel: getMonthLabel(year, month),
    totalVendors: activeVendors.length,
    activeVendorsCount: activeVendors.length,
    totalMonthVolume: Number(totalMonthlyVolume.toFixed(2)),
    totalMonthlyVolume: Number(totalMonthlyVolume.toFixed(2)),
    tierDistribution,
    topVendors,
    closeToNextTier,
    vendorsCloseToNextTier: closeToNextTier,
    manualCommissionVendors,
    recentMovements,
  };
};
