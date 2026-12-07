import crypto from "node:crypto";
import type { PaymentMethodType, Prisma } from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import { runTransaction } from "../utils/dbTransaction.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { logAction } from "./audit.service.js";
import { recordFinancialAudit, recordVendorActivity } from "./financialAudit.service.js";
import {
  enqueueOutboxNotifications,
  flushNotificationOutboxByKeys,
} from "./pushNotification.service.js";
import { getVendorEffectiveCommission } from "./tierCalculation.service.js";
import { generateTransactionNumber } from "./wallet.service.js";

export const createClientPaymentRequest = async (payload: {
  clientId: string;
  requestedAmount: number;
  paymentMethod?: PaymentMethodType;
  clientReference?: string | null;
  idempotencyKey?: string | null;
  ipAddress?: string | null;
}) => {
  const numAmount = Number(payload.requestedAmount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    throw new AppError("requestedAmount must be greater than zero", 400);
  }

  const paymentMethod: PaymentMethodType =
    payload.paymentMethod &&
    ["bank", "wallet", "both"].includes(payload.paymentMethod)
      ? payload.paymentMethod
      : "wallet";

  const client = await prisma.clientAccount.findUnique({
    where: { id: payload.clientId },
  });
  if (!client) {
    throw new AppError("Client not found", 404);
  }

  if (payload.idempotencyKey) {
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
    const existing = await prisma.clientTransaction.findFirst({
      where: {
        clientId: payload.clientId,
        idempotencyKey: payload.idempotencyKey,
        createdAt: { gte: tenMinAgo },
      },
    });
    if (existing) {
      return {
        assigned: Boolean(existing.vendorId),
        status: existing.status,
        transaction: existing,
      };
    }
  }

  const queueEntries = await prisma.fcfsQueue.findMany({
    where: { isActive: true },
    orderBy: { priorityPosition: "asc" },
    include: {
      vendor: {
        include: {
          financialWallet: true,
          bankAccounts: { where: { isActive: true } },
          wallets: { where: { isActive: true } },
        },
      },
    },
  });

  for (const entry of queueEntries) {
    const vendor = entry.vendor;
    if (!vendor.isActive || vendor.verificationStatus !== "approved") {
      continue;
    }

    const wallet = vendor.financialWallet;
    if (!wallet || !wallet.isActive) {
      continue;
    }

    const availableBalance = Math.max(0, wallet.balance - wallet.lockedBalance);
    if (availableBalance < numAmount) {
      await prisma.fcfsQueue.update({
        where: { id: entry.id },
        data: { consecutiveSkips: { increment: 1 } },
      });
      continue;
    }

    const defaultWallet =
      vendor.wallets.find((w) => w.isDefault) ?? vendor.wallets[0] ?? null;
    const defaultBank =
      vendor.bankAccounts.find((b) => b.isDefault) ??
      vendor.bankAccounts[0] ??
      null;

    let selectedPaymentDetails: Record<string, unknown> | null = null;

    if (paymentMethod === "wallet") {
      if (defaultWallet) {
        selectedPaymentDetails = {
          method: "wallet",
          walletId: defaultWallet.id,
          walletName: defaultWallet.walletName,
          walletIdentifier: defaultWallet.walletId,
          qrCode: defaultWallet.qrCode,
        };
      } else if (vendor.bankAccounts.length === 0) {
        selectedPaymentDetails = {
          method: "wallet",
          walletName: "UPI",
          walletIdentifier: `${vendor.localMobileNumber || vendor.mobileNumber}@upi`,
        };
      } else {
        continue;
      }
    } else if (paymentMethod === "bank") {
      if (defaultBank) {
        selectedPaymentDetails = {
          method: "bank",
          bankId: defaultBank.id,
          bankName: defaultBank.bankName,
          accountNumber: defaultBank.accountNumber,
          ifscCode: defaultBank.ifscCode,
          accountHolderName: defaultBank.accountHolderName,
          branchName: defaultBank.branchName,
        };
      } else if (vendor.wallets.length === 0) {
        selectedPaymentDetails = {
          method: "bank",
          bankName: "Direct Bank Transfer",
          accountHolderName: `${vendor.firstName} ${vendor.lastName}`,
        };
      } else {
        continue;
      }
    } else {
      if (!defaultWallet && !defaultBank) {
        continue;
      }
      selectedPaymentDetails = {
        method: "both",
        wallet: defaultWallet,
        bank: defaultBank,
      };
    }

    let allocated = null;
    try {
      allocated = await runTransaction(async (tx) => {
        const debited = await tx.vendorWallet.updateMany({
          where: {
            id: wallet.id,
            balance: { gte: numAmount },
          },
          data: {
            balance: { decrement: numAmount },
            totalClientTransacted: { increment: numAmount },
          },
        });

        if (debited.count === 0) {
          return null;
        }

        const updatedWallet = await tx.vendorWallet.findUniqueOrThrow({
          where: { id: wallet.id },
        });

        if (updatedWallet.balance < updatedWallet.lockedBalance) {
          throw new Error("WALLET_AVAILABLE_BELOW_LOCKED");
        }

        const tierInfo = await getVendorEffectiveCommission(vendor.id, tx);
        const commissionAmount = Number(
          ((numAmount * tierInfo.commissionPercentage) / 100).toFixed(2)
        );

        const clientTxCode = `CTX-${Date.now().toString(36).toUpperCase()}-${crypto
          .randomBytes(2)
          .toString("hex")
          .toUpperCase()}`;

        const clientTx = await tx.clientTransaction.create({
          data: {
            transactionId: clientTxCode,
            clientId: payload.clientId,
            vendorId: vendor.id,
            requestedAmount: numAmount,
            allocatedAmount: numAmount,
            paymentMethod,
            status: "ASSIGNED",
            allocationStatus: "ALLOCATED",
            paymentDetails: selectedPaymentDetails as Prisma.InputJsonValue,
            vendorBalanceBefore: wallet.balance,
            vendorBalanceAfter: updatedWallet.balance,
            tierAtTransaction: tierInfo.tierName,
            commissionPercentage: tierInfo.commissionPercentage,
            commissionAmount,
            priorityPosition: entry.priorityPosition,
            clientReference: payload.clientReference || null,
            idempotencyKey: payload.idempotencyKey || null,
            ipAddress: payload.ipAddress || null,
            allocationTimestamp: new Date(),
          },
        });

        const walletTx = await tx.walletTransaction.create({
          data: {
            transactionNumber: generateTransactionNumber("WTX"),
            vendorId: vendor.id,
            walletId: wallet.id,
            transactionType: "DEBIT_CLIENT_TRANSACTION",
            amount: numAmount,
            balanceBefore: wallet.balance,
            balanceAfter: updatedWallet.balance,
            referenceType: "ClientTransaction",
            referenceId: clientTx.id,
            description: `Allocated ₹${numAmount} for client transaction ${clientTx.transactionId}`,
            createdBy: "system",
          },
        });

        const availAfterDebit = Math.max(
          0,
          updatedWallet.balance - updatedWallet.lockedBalance
        );
        const outboxKeys = await enqueueOutboxNotifications(tx, [
          {
            ownerRole: "vendor",
            userId: vendor.id,
            category: "wallet",
            type: "wallet_debited",
            title: "Amount Debited",
            body: `₹${numAmount.toLocaleString("en-IN")} has been debited from your wallet. Available balance: ₹${availAfterDebit.toLocaleString("en-IN")}. Ref: ${walletTx.transactionNumber} (${clientTx.transactionId}).`,
            screen: "/(vendor)/statement",
            channelId: "payments",
            priority: "high",
            relatedTransactionId: walletTx.transactionNumber,
            idempotencyKey: `fcfs_wallet_debit:${clientTx.id}`,
            data: {
              amount: numAmount,
              balance: availAfterDebit,
              walletBalance: updatedWallet.balance,
              transactionNumber: walletTx.transactionNumber,
              transactionId: clientTx.transactionId,
              paymentMethod,
            },
          },
          {
            ownerRole: "vendor",
            userId: vendor.id,
            category: "payment",
            type: "client_payment_allocated",
            title: "New Incoming Payment Assigned",
            body: `Order ${clientTx.transactionId} for ₹${numAmount.toLocaleString("en-IN")} (${paymentMethod}) has been allocated to your account.`,
            screen: "/(vendor)/statement",
            channelId: "payments",
            priority: "high",
            relatedTransactionId: clientTx.transactionId,
            idempotencyKey: `fcfs_assigned:${clientTx.id}`,
            data: {
              transactionId: clientTx.transactionId,
              amount: numAmount,
              paymentMethod,
            },
          },
        ]);

        await tx.fcfsQueue.update({
          where: { id: entry.id },
          data: {
            lastAllocatedAt: new Date(),
            consecutiveSkips: 0,
            totalAllocatedTransactions: { increment: 1 },
            totalAllocatedVolume: { increment: numAmount },
          },
        });

        await logAction({
          actor: "system",
          actorRole: "system",
          action: "CLIENT_PAYMENT_REQUEST_ALLOCATED",
          targetType: "ClientTransaction",
          targetId: clientTx.id,
          metadata: {
            vendorId: vendor.id,
            requestedAmount: numAmount,
            paymentMethod,
            priorityPosition: entry.priorityPosition,
          },
          ipAddress: payload.ipAddress || null,
          db: tx,
        });

        await recordVendorActivity({
          vendorId: vendor.id,
          actorId: "system",
          actorRole: "system",
          eventType: "FCFS_ORDER_ALLOCATED",
          summary: `Allocated customer order ${clientTx.transactionId} for ₹${numAmount.toLocaleString("en-IN")} (${paymentMethod})`,
          entityType: "CLIENT_TRANSACTION",
          entityId: clientTx.id,
          newValue: { status: clientTx.status, requestedAmount: numAmount, paymentMethod },
          ipAddress: payload.ipAddress || null,
          db: tx,
        });

        await recordFinancialAudit({
          entityType: "CLIENT_TRANSACTION",
          entityId: clientTx.id,
          referenceCode: clientTx.transactionId,
          vendorId: vendor.id,
          clientId: payload.clientId,
          orderId: clientTx.transactionId,
          eventType: "CLIENT_PAYMENT_REQUEST_ALLOCATED",
          financialStatus: "REQUESTED",
          requestedAmount: numAmount,
          paymentMethod,
          actorId: "system",
          actorRole: "system",
          newState: { status: clientTx.status, vendorId: vendor.id },
          ipAddress: payload.ipAddress || null,
          db: tx,
        });

        return {
          assigned: true,
          status: clientTx.status,
          transaction: clientTx,
          vendor: {
            id: vendor.id,
            firstName: vendor.firstName,
            lastName: vendor.lastName,
          },
          wallet: updatedWallet,
          paymentDetails: selectedPaymentDetails,
          outboxKeys,
        };
      });
    } catch (err) {
      if (!(err instanceof Error && err.message === "WALLET_AVAILABLE_BELOW_LOCKED")) {
        throw err;
      }
    }

    if (allocated) {
      emitRealtimeEvent({
        event: "client_payment:updated",
        vendorId: allocated.vendor.id,
        payload: {
          action: "allocated",
          transactionId: allocated.transaction.transactionId,
          status: allocated.status,
          requestedAmount: numAmount,
        },
      });
      emitRealtimeEvent({
        event: "wallet:updated",
        vendorId: allocated.vendor.id,
        payload: {
          action: "allocated",
          walletBalance: allocated.wallet.balance,
        },
      });
      emitRealtimeEvent({
        event: "queue:updated",
        vendorId: allocated.vendor.id,
        payload: {
          action: "allocated",
        },
      });
      void flushNotificationOutboxByKeys(allocated.outboxKeys);
      return allocated;
    }
  }

  return {
    assigned: false,
    status: "PENDING",
    transaction: null,
  };
};

export const allocateClientTransaction = async (payload: {
  clientId: string;
  requestedAmount: number;
  paymentMethod?: PaymentMethodType;
  clientReference?: string | null;
  idempotencyKey?: string | null;
  ipAddress?: string | null;
}) => {
  const result = await createClientPaymentRequest(payload);
  if (!result.assigned || !result.transaction) {
    throw new AppError(
      "No eligible active vendor with sufficient balance available in FCFS queue",
      400
    );
  }
  return result;
};

export const getClientTransactionsAdmin = async (
  query: { page?: unknown; limit?: unknown; vendorId?: unknown; clientId?: unknown } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );

  const where: Prisma.ClientTransactionWhereInput = {};
  if (typeof query.vendorId === "string" && query.vendorId.trim()) {
    where.vendorId = query.vendorId.trim();
  }
  if (typeof query.clientId === "string" && query.clientId.trim()) {
    where.clientId = query.clientId.trim();
  }

  const [transactions, total] = await Promise.all([
    prisma.clientTransaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        client: {
          select: { id: true, firstName: true, lastName: true, email: true, mobile: true },
        },
        vendor: {
          select: { id: true, firstName: true, lastName: true, email: true, mobileNumber: true },
        },
      },
    }),
    prisma.clientTransaction.count({ where }),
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
