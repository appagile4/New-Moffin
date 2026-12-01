import type { Prisma, VendorTier } from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { logAction } from "./audit.service.js";

export interface DefaultTierSeed {
  name: string;
  divisionGroup: string;
  level: string | null;
  displayName: string;
  minTopUp: number;
  maxTopUp: number;
  commissionRate: number;
  orderPriority: number;
  description: string;
}

const DEFAULT_TIERS: DefaultTierSeed[] = [
  // BRONZE (1..5)
  { name: "Bronze V", divisionGroup: "Bronze", level: "V", displayName: "Bronze V", minTopUp: 0, maxTopUp: 20000, commissionRate: 1.0, orderPriority: 1, description: "Entry vendor tier (₹0 - ₹20,000 monthly top-up)" },
  { name: "Bronze IV", divisionGroup: "Bronze", level: "IV", displayName: "Bronze IV", minTopUp: 20001, maxTopUp: 50000, commissionRate: 1.1, orderPriority: 2, description: "Bronze Division IV (₹20,001 - ₹50,000)" },
  { name: "Bronze III", divisionGroup: "Bronze", level: "III", displayName: "Bronze III", minTopUp: 50001, maxTopUp: 100000, commissionRate: 1.2, orderPriority: 3, description: "Bronze Division III (₹50,001 - ₹1,00,000)" },
  { name: "Bronze II", divisionGroup: "Bronze", level: "II", displayName: "Bronze II", minTopUp: 100001, maxTopUp: 150000, commissionRate: 1.3, orderPriority: 4, description: "Bronze Division II (₹1,00,001 - ₹1,50,000)" },
  { name: "Bronze I", divisionGroup: "Bronze", level: "I", displayName: "Bronze I", minTopUp: 150001, maxTopUp: 200000, commissionRate: 1.4, orderPriority: 5, description: "Bronze Division I (₹1,50,001 - ₹2,00,000)" },
  // SILVER (6..10)
  { name: "Silver V", divisionGroup: "Silver", level: "V", displayName: "Silver V", minTopUp: 200001, maxTopUp: 300000, commissionRate: 1.5, orderPriority: 6, description: "Silver Division V (₹2,00,001 - ₹3,00,000)" },
  { name: "Silver IV", divisionGroup: "Silver", level: "IV", displayName: "Silver IV", minTopUp: 300001, maxTopUp: 400000, commissionRate: 1.6, orderPriority: 7, description: "Silver Division IV (₹3,00,001 - ₹4,00,000)" },
  { name: "Silver III", divisionGroup: "Silver", level: "III", displayName: "Silver III", minTopUp: 400001, maxTopUp: 500000, commissionRate: 1.7, orderPriority: 8, description: "Silver Division III (₹4,00,001 - ₹5,00,000)" },
  { name: "Silver II", divisionGroup: "Silver", level: "II", displayName: "Silver II", minTopUp: 500001, maxTopUp: 600000, commissionRate: 1.8, orderPriority: 9, description: "Silver Division II (₹5,00,001 - ₹6,00,000)" },
  { name: "Silver I", divisionGroup: "Silver", level: "I", displayName: "Silver I", minTopUp: 600001, maxTopUp: 700000, commissionRate: 1.9, orderPriority: 10, description: "Silver Division I (₹6,00,001 - ₹7,00,000)" },
  // GOLD (11..15)
  { name: "Gold V", divisionGroup: "Gold", level: "V", displayName: "Gold V", minTopUp: 700001, maxTopUp: 900000, commissionRate: 2.0, orderPriority: 11, description: "Gold Division V (₹7,00,001 - ₹9,00,000)" },
  { name: "Gold IV", divisionGroup: "Gold", level: "IV", displayName: "Gold IV", minTopUp: 900001, maxTopUp: 1100000, commissionRate: 2.1, orderPriority: 12, description: "Gold Division IV (₹9,00,001 - ₹11,00,000)" },
  { name: "Gold III", divisionGroup: "Gold", level: "III", displayName: "Gold III", minTopUp: 1100001, maxTopUp: 1300000, commissionRate: 2.2, orderPriority: 13, description: "Gold Division III (₹11,00,001 - ₹13,00,000)" },
  { name: "Gold II", divisionGroup: "Gold", level: "II", displayName: "Gold II", minTopUp: 1300001, maxTopUp: 1500000, commissionRate: 2.3, orderPriority: 14, description: "Gold Division II (₹13,00,001 - ₹15,00,000)" },
  { name: "Gold I", divisionGroup: "Gold", level: "I", displayName: "Gold I", minTopUp: 1500001, maxTopUp: 1800000, commissionRate: 2.4, orderPriority: 15, description: "Gold Division I (₹15,00,001 - ₹18,00,000)" },
  // PLATINUM (16..20)
  { name: "Platinum V", divisionGroup: "Platinum", level: "V", displayName: "Platinum V", minTopUp: 1800001, maxTopUp: 2200000, commissionRate: 2.5, orderPriority: 16, description: "Platinum Division V (₹18,00,001 - ₹22,00,000)" },
  { name: "Platinum IV", divisionGroup: "Platinum", level: "IV", displayName: "Platinum IV", minTopUp: 2200001, maxTopUp: 2600000, commissionRate: 2.6, orderPriority: 17, description: "Platinum Division IV (₹22,00,001 - ₹26,00,000)" },
  { name: "Platinum III", divisionGroup: "Platinum", level: "III", displayName: "Platinum III", minTopUp: 2600001, maxTopUp: 3000000, commissionRate: 2.7, orderPriority: 18, description: "Platinum Division III (₹26,00,001 - ₹30,00,000)" },
  { name: "Platinum II", divisionGroup: "Platinum", level: "II", displayName: "Platinum II", minTopUp: 3000001, maxTopUp: 3500000, commissionRate: 2.8, orderPriority: 19, description: "Platinum Division II (₹30,00,001 - ₹35,00,000)" },
  { name: "Platinum I", divisionGroup: "Platinum", level: "I", displayName: "Platinum I", minTopUp: 3500001, maxTopUp: 4000000, commissionRate: 2.9, orderPriority: 20, description: "Platinum Division I (₹35,00,001 - ₹40,00,000)" },
  // DIAMOND (21..25)
  { name: "Diamond V", divisionGroup: "Diamond", level: "V", displayName: "Diamond V", minTopUp: 4000001, maxTopUp: 4600000, commissionRate: 3.0, orderPriority: 21, description: "Diamond Division V (₹40,00,001 - ₹46,00,000)" },
  { name: "Diamond IV", divisionGroup: "Diamond", level: "IV", displayName: "Diamond IV", minTopUp: 4600001, maxTopUp: 5200000, commissionRate: 3.1, orderPriority: 22, description: "Diamond Division IV (₹46,00,001 - ₹52,00,000)" },
  { name: "Diamond III", divisionGroup: "Diamond", level: "III", displayName: "Diamond III", minTopUp: 5200001, maxTopUp: 5800000, commissionRate: 3.2, orderPriority: 23, description: "Diamond Division III (₹52,00,001 - ₹58,00,000)" },
  { name: "Diamond II", divisionGroup: "Diamond", level: "II", displayName: "Diamond II", minTopUp: 5800001, maxTopUp: 6500000, commissionRate: 3.3, orderPriority: 24, description: "Diamond Division II (₹58,00,001 - ₹65,00,000)" },
  { name: "Diamond I", divisionGroup: "Diamond", level: "I", displayName: "Diamond I", minTopUp: 6500001, maxTopUp: 7500000, commissionRate: 3.4, orderPriority: 25, description: "Diamond Division I (₹65,00,001 - ₹75,00,000)" },
  // CROWN (26..30)
  { name: "Crown V", divisionGroup: "Crown", level: "V", displayName: "Crown V", minTopUp: 7500001, maxTopUp: 8500000, commissionRate: 3.5, orderPriority: 26, description: "Crown Division V (₹75,00,001 - ₹85,00,000)" },
  { name: "Crown IV", divisionGroup: "Crown", level: "IV", displayName: "Crown IV", minTopUp: 8500001, maxTopUp: 10000000, commissionRate: 3.6, orderPriority: 27, description: "Crown Division IV (₹85,00,001 - ₹1,00,00,000)" },
  { name: "Crown III", divisionGroup: "Crown", level: "III", displayName: "Crown III", minTopUp: 10000001, maxTopUp: 12000000, commissionRate: 3.7, orderPriority: 28, description: "Crown Division III (₹1,00,00,001 - ₹1,20,00,000)" },
  { name: "Crown II", divisionGroup: "Crown", level: "II", displayName: "Crown II", minTopUp: 12000001, maxTopUp: 14000000, commissionRate: 3.8, orderPriority: 29, description: "Crown Division II (₹1,20,00,001 - ₹1,40,00,000)" },
  { name: "Crown I", divisionGroup: "Crown", level: "I", displayName: "Crown I", minTopUp: 14000001, maxTopUp: 17000000, commissionRate: 3.9, orderPriority: 30, description: "Crown Division I (₹1,40,00,001 - ₹1,70,00,000)" },
  // ACE (31)
  { name: "Ace", divisionGroup: "Ace", level: null, displayName: "Ace", minTopUp: 17000001, maxTopUp: 1000000000, commissionRate: 4.0, orderPriority: 31, description: "Supreme Elite Tier (₹1.7 Cr+ monthly volume)" },
];

export type TierWithVirtuals = VendorTier & {
  minAmount: number;
  maxAmount: number;
  commissionPercentage: number;
  priorityRank: number;
};

export const formatTierWithVirtuals = (tier: VendorTier): TierWithVirtuals => ({
  ...tier,
  minAmount: tier.minTopUp,
  maxAmount: tier.maxTopUp,
  commissionPercentage: tier.commissionRate,
  priorityRank: tier.orderPriority,
});

export const seedDefaultTiers = async (): Promise<void> => {
  const existingCount = await prisma.vendorTier.count();
  if (existingCount > 0) {
    return;
  }

  await prisma.vendorTier.createMany({
    data: DEFAULT_TIERS.map((tier) => ({
      ...tier,
      isActive: true,
    })),
    skipDuplicates: true,
  });
};

export const validateTierRanges = async (
  minTopUp: number,
  maxTopUp: number,
  excludeTierId?: string
): Promise<void> => {
  const minVal = Number(minTopUp);
  const maxVal = Number(maxTopUp);

  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    throw new AppError("minTopUp and maxTopUp must be valid numbers", 400);
  }
  if (minVal < 0 || maxVal < 0) {
    throw new AppError("Top-up thresholds cannot be negative", 400);
  }
  if (minVal > maxVal) {
    throw new AppError("minTopUp cannot exceed maxTopUp", 400);
  }

  const activeTiers = await prisma.vendorTier.findMany({
    where: {
      isActive: true,
      ...(excludeTierId ? { id: { not: excludeTierId } } : {}),
    },
  });

  for (const tier of activeTiers) {
    if (minVal <= tier.maxTopUp && maxVal >= tier.minTopUp) {
      throw new AppError(
        `Range (${minVal} - ${maxVal}) overlaps with active tier "${tier.displayName}" (${tier.minTopUp} - ${tier.maxTopUp})`,
        400
      );
    }
  }
};

export const getAllTiers = async (
  filter: { isActive?: boolean; divisionGroup?: string } = {}
): Promise<TierWithVirtuals[]> => {
  await seedDefaultTiers();

  const where: Prisma.VendorTierWhereInput = {};
  if (filter.isActive !== undefined) {
    where.isActive = filter.isActive;
  }
  if (filter.divisionGroup) {
    where.divisionGroup = filter.divisionGroup;
  }

  const tiers = await prisma.vendorTier.findMany({
    where,
    orderBy: [{ orderPriority: "asc" }, { minTopUp: "asc" }],
  });

  return tiers.map(formatTierWithVirtuals);
};

export const getTierById = async (id: string): Promise<TierWithVirtuals> => {
  const tier = await prisma.vendorTier.findUnique({ where: { id } });
  if (!tier) {
    throw new AppError("Vendor tier not found", 404);
  }
  return formatTierWithVirtuals(tier);
};

export interface TierInputPayload {
  name?: string;
  divisionGroup?: string;
  level?: string | null;
  displayName?: string;
  minTopUp?: number;
  minAmount?: number;
  maxTopUp?: number;
  maxAmount?: number;
  commissionRate?: number;
  commissionPercentage?: number;
  orderPriority?: number;
  priorityRank?: number;
  icon?: string | null;
  description?: string | null;
  isActive?: boolean;
}

export const createTier = async (
  data: TierInputPayload,
  adminId?: string
): Promise<TierWithVirtuals> => {
  const name = data.name?.trim() || data.displayName?.trim();
  const displayName = data.displayName?.trim() || name;
  const divisionGroup = data.divisionGroup?.trim();
  const minTopUp = Number(data.minTopUp ?? data.minAmount);
  const maxTopUp = Number(data.maxTopUp ?? data.maxAmount);
  const commissionRate = Number(
    data.commissionRate ?? data.commissionPercentage ?? 1.0
  );
  const orderPriority = Number(data.orderPriority ?? data.priorityRank ?? 1);
  const isActive = data.isActive !== false;

  if (!name || !displayName || !divisionGroup) {
    throw new AppError(
      "name, displayName, and divisionGroup are required",
      400
    );
  }
  if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
    throw new AppError("commissionRate must be between 0 and 100", 400);
  }

  if (isActive) {
    await validateTierRanges(minTopUp, maxTopUp);
  }

  const dup = await prisma.vendorTier.findUnique({ where: { displayName } });
  if (dup) {
    throw new AppError(`A tier named "${displayName}" already exists`, 400);
  }

  const tier = await prisma.vendorTier.create({
    data: {
      name,
      divisionGroup,
      level: data.level?.trim() || null,
      displayName,
      minTopUp,
      maxTopUp,
      commissionRate,
      orderPriority,
      icon: data.icon?.trim() || null,
      description: data.description?.trim() || null,
      isActive,
      createdBy: adminId || null,
      updatedBy: adminId || null,
    },
  });

  await logAction({
    actor: adminId || "system",
    actorRole: adminId ? "super_admin" : "system",
    action: "TIER_CREATED",
    targetType: "VendorTier",
    targetId: tier.id,
    metadata: {
      displayName: tier.displayName,
      minTopUp: tier.minTopUp,
      maxTopUp: tier.maxTopUp,
      commissionRate: tier.commissionRate,
    },
  });

  const formatted = formatTierWithVirtuals(tier);
  emitRealtimeEvent({
    event: "tier:updated",
    includeAllVendors: true,
    payload: { action: "created", tierId: tier.id },
  });
  return formatted;
};

export const updateTier = async (
  id: string,
  data: TierInputPayload,
  adminId?: string
): Promise<TierWithVirtuals> => {
  const existing = await prisma.vendorTier.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("Vendor tier not found", 404);
  }

  const nextMin = Number(data.minTopUp ?? data.minAmount ?? existing.minTopUp);
  const nextMax = Number(data.maxTopUp ?? data.maxAmount ?? existing.maxTopUp);
  const nextActive = data.isActive !== undefined ? Boolean(data.isActive) : existing.isActive;
  const nextCommission = Number(
    data.commissionRate ?? data.commissionPercentage ?? existing.commissionRate
  );

  if (!Number.isFinite(nextCommission) || nextCommission < 0 || nextCommission > 100) {
    throw new AppError("commissionRate must be between 0 and 100", 400);
  }

  if (nextActive) {
    await validateTierRanges(nextMin, nextMax, id);
  }

  const nextDisplayName = data.displayName?.trim() || existing.displayName;
  if (nextDisplayName !== existing.displayName) {
    const dup = await prisma.vendorTier.findUnique({
      where: { displayName: nextDisplayName },
    });
    if (dup) {
      throw new AppError(`A tier named "${nextDisplayName}" already exists`, 400);
    }
  }

  const updated = await prisma.vendorTier.update({
    where: { id },
    data: {
      name: data.name?.trim() || existing.name,
      divisionGroup: data.divisionGroup?.trim() || existing.divisionGroup,
      level: data.level !== undefined ? data.level?.trim() || null : existing.level,
      displayName: nextDisplayName,
      minTopUp: nextMin,
      maxTopUp: nextMax,
      commissionRate: nextCommission,
      orderPriority: Number(
        data.orderPriority ?? data.priorityRank ?? existing.orderPriority
      ),
      icon: data.icon !== undefined ? data.icon?.trim() || null : existing.icon,
      description:
        data.description !== undefined
          ? data.description?.trim() || null
          : existing.description,
      isActive: nextActive,
      updatedBy: adminId || null,
    },
  });

  await logAction({
    actor: adminId || "system",
    actorRole: adminId ? "super_admin" : "system",
    action: "TIER_UPDATED",
    targetType: "VendorTier",
    targetId: updated.id,
    metadata: {
      displayName: updated.displayName,
      minTopUp: updated.minTopUp,
      maxTopUp: updated.maxTopUp,
      commissionRate: updated.commissionRate,
      isActive: updated.isActive,
    },
  });

  const formatted = formatTierWithVirtuals(updated);
  emitRealtimeEvent({
    event: "tier:updated",
    includeAllVendors: true,
    payload: { action: "updated", tierId: updated.id },
  });
  return formatted;
};

export const deleteTier = async (
  id: string,
  adminId?: string
): Promise<{ message: string }> => {
  const existing = await prisma.vendorTier.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("Vendor tier not found", 404);
  }

  await prisma.vendorTier.delete({ where: { id } });

  await logAction({
    actor: adminId || "system",
    actorRole: adminId ? "super_admin" : "system",
    action: "TIER_DELETED",
    targetType: "VendorTier",
    targetId: id,
    metadata: { displayName: existing.displayName },
  });

  emitRealtimeEvent({
    event: "tier:updated",
    includeAllVendors: true,
    payload: { action: "deleted", tierId: id },
  });

  return { message: `Tier "${existing.displayName}" deleted successfully` };
};
