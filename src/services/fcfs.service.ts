import type { FcfsQueue, Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import { runTransaction } from "../utils/dbTransaction.js";
import { parsePaginationParams, sanitizeVendorRecord } from "../utils/vendorSanitizer.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { logAction } from "./audit.service.js";
import { getOrCreateVendorWallet } from "./wallet.service.js";

export const syncVendorToQueue = async (
  vendorId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<FcfsQueue> => {
  const existing = await db.fcfsQueue.findUnique({ where: { vendorId } });
  if (existing) return existing;

  const maxAgg = await db.fcfsQueue.aggregate({
    _max: { priorityPosition: true },
  });
  const nextPosition = (maxAgg._max.priorityPosition ?? 0) + 1;

  await db.fcfsQueue.createMany({
    data: [
      {
        vendorId,
        priorityPosition: nextPosition,
        isActive: true,
        consecutiveSkips: 0,
      },
    ],
    skipDuplicates: true,
  });

  return db.fcfsQueue.findUniqueOrThrow({ where: { vendorId } });
};

export const moveVendorToEndOfQueue = async (
  vendorId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<FcfsQueue> => {
  const run = async (tx: Prisma.TransactionClient) => {
    const entry = await syncVendorToQueue(vendorId, tx);
    const maxAgg = await tx.fcfsQueue.aggregate({
      _max: { priorityPosition: true },
    });
    const maxPos = maxAgg._max.priorityPosition ?? entry.priorityPosition;

    if (entry.priorityPosition < maxPos) {
      await tx.fcfsQueue.updateMany({
        where: {
          priorityPosition: {
            gt: entry.priorityPosition,
            lte: maxPos,
          },
        },
        data: {
          priorityPosition: { decrement: 1 },
        },
      });
    }

    return tx.fcfsQueue.update({
      where: { id: entry.id },
      data: {
        priorityPosition: maxPos,
        consecutiveSkips: 0,
      },
    });
  };

  return runTransaction(run, db);
};

export const getQueue = async (
  query: { isActive?: unknown; page?: unknown; limit?: unknown } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    50,
    200
  );

  const vendors = await prisma.vendor.findMany({
    select: { id: true },
  });
  const existingQueue = await prisma.fcfsQueue.findMany({
    select: { id: true, vendorId: true },
  });

  const validVendorIds = new Set(vendors.map((v) => v.id));
  const queuedVendorIds = new Set(existingQueue.map((q) => q.vendorId));

  const orphanedIds = existingQueue
    .filter((q) => !validVendorIds.has(q.vendorId))
    .map((q) => q.id);

  if (orphanedIds.length > 0) {
    await prisma.fcfsQueue.deleteMany({
      where: { id: { in: orphanedIds } },
    });
  }

  for (const vendor of vendors) {
    if (!queuedVendorIds.has(vendor.id)) {
      await syncVendorToQueue(vendor.id);
    }
  }

  const where: Prisma.FcfsQueueWhereInput = {};
  if (query.isActive === true || query.isActive === "true") {
    where.isActive = true;
  } else if (query.isActive === false || query.isActive === "false") {
    where.isActive = false;
  }

  const [entries, total] = await Promise.all([
    prisma.fcfsQueue.findMany({
      where,
      orderBy: { priorityPosition: "asc" },
      skip,
      take: limit,
      include: {
        vendor: {
          include: {
            financialWallet: true,
            bankAccounts: { where: { isActive: true } },
            wallets: { where: { isActive: true } },
          },
        },
      },
    }),
    prisma.fcfsQueue.count({ where }),
  ]);

  const queue = entries.map((entry, idx) => {
    const wallet = entry.vendor.financialWallet;
    const balance = wallet?.balance ?? 0;
    const lockedBalance = wallet?.lockedBalance ?? 0;
    const availableBalance = Math.max(0, balance - lockedBalance);
    const hasPaymentDestinations =
      entry.vendor.bankAccounts.length > 0 || entry.vendor.wallets.length > 0;

    let isEligible = true;
    let eligibilityReason = "Eligible for client allocation";

    if (!entry.isActive) {
      isEligible = false;
      eligibilityReason = "Queue entry paused";
    } else if (!entry.vendor.isActive) {
      isEligible = false;
      eligibilityReason = "Vendor account deactivated";
    } else if (entry.vendor.verificationStatus !== "approved") {
      isEligible = false;
      eligibilityReason = "Vendor KYC pending/rejected";
    } else if (availableBalance <= 0) {
      isEligible = false;
      eligibilityReason = "Insufficient available wallet balance";
    } else if (!hasPaymentDestinations) {
      isEligible = false;
      eligibilityReason = "No active bank account or payment wallet configured";
    }

    return {
      id: entry.id,
      vendorId: entry.vendorId,
      priorityPosition: entry.priorityPosition,
      rank: skip + idx + 1,
      isActive: entry.isActive,
      lastAllocatedAt: entry.lastAllocatedAt,
      consecutiveSkips: entry.consecutiveSkips,
      totalAllocatedTransactions: entry.totalAllocatedTransactions,
      totalAllocatedVolume: entry.totalAllocatedVolume,
      vendor: sanitizeVendorRecord(entry.vendor),
      wallet: wallet
        ? { ...wallet, availableBalance }
        : { balance: 0, lockedBalance: 0, availableBalance: 0, currency: "INR" },
      bankAccounts: entry.vendor.bankAccounts,
      wallets: entry.vendor.wallets,
      isEligible,
      eligibilityReason,
    };
  });

  return {
    queue,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const reorderQueue = async (
  payload: {
    vendorId?: string;
    newPriorityPosition?: number;
    vendorOrder?: string[];
  },
  adminId?: string
) => {
  if (Array.isArray(payload.vendorOrder) && payload.vendorOrder.length > 0) {
    const uniqueOrder = [...new Set(payload.vendorOrder.map(String))];

    await runTransaction(async (tx) => {
      for (const vid of uniqueOrder) {
        await syncVendorToQueue(vid, tx);
      }

      for (let i = 0; i < uniqueOrder.length; i++) {
        await tx.fcfsQueue.updateMany({
          where: { vendorId: uniqueOrder[i] },
          data: { priorityPosition: i + 1 },
        });
      }

      const remaining = await tx.fcfsQueue.findMany({
        where: { vendorId: { notIn: uniqueOrder } },
        orderBy: { priorityPosition: "asc" },
      });

      for (let i = 0; i < remaining.length; i++) {
        await tx.fcfsQueue.update({
          where: { id: remaining[i].id },
          data: { priorityPosition: uniqueOrder.length + i + 1 },
        });
      }

      await logAction({
        actor: adminId || "system",
        actorRole: "super_admin",
        action: "FCFS_PRIORITY_BATCH_REORDERED",
        targetType: "FCFSQueue",
        targetId: "batch",
        metadata: { vendorOrder: uniqueOrder },
        db: tx,
      });
    });

    emitRealtimeEvent({
      event: "queue:updated",
      includeAllVendors: false,
      vendorIds: uniqueOrder,
      payload: {
        action: "reordered_batch",
        vendorOrder: uniqueOrder,
      },
    });

    return { vendorOrder: uniqueOrder };
  }

  const vendorId = payload.vendorId;
  const newPosition = Number(payload.newPriorityPosition);
  if (!vendorId || !Number.isInteger(newPosition) || newPosition < 1) {
    throw new AppError(
      "Provide either vendorOrder array or valid vendorId and newPriorityPosition (>= 1)",
      400
    );
  }

  const updated = await runTransaction(async (tx) => {
    const entry = await syncVendorToQueue(vendorId, tx);
    const totalCount = await tx.fcfsQueue.count();
    const clampedPos = Math.min(newPosition, Math.max(1, totalCount));
    const oldPos = entry.priorityPosition;

    if (clampedPos !== oldPos) {
      if (clampedPos < oldPos) {
        await tx.fcfsQueue.updateMany({
          where: {
            priorityPosition: { gte: clampedPos, lt: oldPos },
          },
          data: { priorityPosition: { increment: 1 } },
        });
      } else {
        await tx.fcfsQueue.updateMany({
          where: {
            priorityPosition: { gt: oldPos, lte: clampedPos },
          },
          data: { priorityPosition: { decrement: 1 } },
        });
      }
    }

    const updated = await tx.fcfsQueue.update({
      where: { id: entry.id },
      data: { priorityPosition: clampedPos },
    });

    await logAction({
      actor: adminId || "system",
      actorRole: "super_admin",
      action: "FCFS_PRIORITY_REORDERED",
      targetType: "FCFSQueue",
      targetId: entry.id,
      metadata: {
        vendorId,
        previousPosition: oldPos,
        newPriorityPosition: clampedPos,
      },
      db: tx,
    });

    return updated;
  });

  emitRealtimeEvent({
    event: "queue:updated",
    vendorId,
    payload: {
      action: "reordered",
      priorityPosition: updated.priorityPosition,
    },
  });

  return updated;
};

export const getVendorQueueStatus = async (vendorId: string) => {
  const [entry, wallet] = await Promise.all([
    syncVendorToQueue(vendorId),
    getOrCreateVendorWallet(vendorId),
  ]);

  const [aheadInQueue, totalVendorsInQueue] = await Promise.all([
    prisma.fcfsQueue.count({
      where: {
        isActive: true,
        priorityPosition: { lt: entry.priorityPosition },
      },
    }),
    prisma.fcfsQueue.count({ where: { isActive: true } }),
  ]);

  const availableBalance = Math.max(0, wallet.balance - wallet.lockedBalance);

  return {
    priorityPosition: entry.priorityPosition,
    aheadInQueue,
    totalVendorsInQueue,
    isQueueActive: entry.isActive,
    lastAllocatedAt: entry.lastAllocatedAt,
    consecutiveSkips: entry.consecutiveSkips,
    totalAllocatedTransactions: entry.totalAllocatedTransactions,
    totalAllocatedVolume: entry.totalAllocatedVolume,
    availableBalance,
  };
};
