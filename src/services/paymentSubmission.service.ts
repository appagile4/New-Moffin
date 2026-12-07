import type {
  ClientTransactionStatus,
  Prisma,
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
  sendNotificationToUser,
} from "./pushNotification.service.js";
import { getVendorEffectiveCommission } from "./tierCalculation.service.js";
import { generateTransactionNumber, getOrCreateVendorWallet } from "./wallet.service.js";

const buildPaymentLookupWhere = (
  paymentId: string,
  vendorId?: string
): Prisma.ClientTransactionWhereInput => ({
  ...(isValidUuid(paymentId)
    ? { OR: [{ id: paymentId }, { transactionId: paymentId }] }
    : { transactionId: paymentId }),
  ...(vendorId ? { vendorId } : {}),
});

export const submitClientPayment = async ({
  clientId,
  paymentRequestId,
  amount,
  paymentMethod,
  transactionId,
  walletId = null,
  bankId = null,
  ipAddress = null,
}: {
  clientId: string;
  paymentRequestId: string;
  amount: number | string;
  paymentMethod?: string | null;
  transactionId: string;
  walletId?: string | null;
  bankId?: string | null;
  ipAddress?: string | null;
}) => {
  if (!paymentRequestId) {
    throw new AppError("paymentRequestId is required", 400);
  }
  const cleanExternalTxId = transactionId ? String(transactionId).trim() : "";
  if (!cleanExternalTxId) {
    throw new AppError(
      "External Transaction ID (UTR / Reference number) is required",
      400
    );
  }

  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    throw new AppError(
      "Payment amount must be a valid number greater than 0",
      400
    );
  }

  const tx = await prisma.clientTransaction.findFirst({
    where: {
      ...(isValidUuid(paymentRequestId)
        ? { OR: [{ id: paymentRequestId }, { transactionId: paymentRequestId }] }
        : { transactionId: paymentRequestId }),
      clientId,
    },
    include: {
      vendor: {
        include: {
          bankAccounts: { where: { isActive: true } },
          wallets: { where: { isActive: true } },
        },
      },
    },
  });

  if (!tx) {
    throw new AppError("Payment request not found or unauthorized", 404);
  }
  if (tx.status === "APPROVED" || tx.status === "COMPLETED") {
    throw new AppError(
      "This payment request has already been approved and settled",
      400
    );
  }
  if (tx.status === "REJECTED") {
    throw new AppError(
      "This payment request was rejected and cannot be submitted",
      400
    );
  }

  const maxAllowed =
    tx.allocatedAmount > 0 ? tx.allocatedAmount : tx.requestedAmount;
  if (numAmount > maxAllowed) {
    throw new AppError(
      `Submitted amount (₹${numAmount}) cannot exceed the allocated amount (₹${maxAllowed})`,
      400
    );
  }

  const assignedMethod = tx.paymentMethod?.toLowerCase().trim() || "";
  const rawSubmittedMethod = String(paymentMethod || "").toLowerCase().trim();
  const normalizedMethod =
    rawSubmittedMethod ||
    (assignedMethod === "both"
      ? walletId
        ? "wallet"
        : bankId
          ? "bank"
          : ""
      : assignedMethod);

  if (
    assignedMethod &&
    assignedMethod !== "both" &&
    normalizedMethod !== assignedMethod
  ) {
    throw new AppError(
      `Payment method "${normalizedMethod}" does not match assigned method "${tx.paymentMethod}"`,
      400
    );
  }
  if (
    assignedMethod === "both" &&
    normalizedMethod !== "wallet" &&
    normalizedMethod !== "bank"
  ) {
    throw new AppError(
      'Payment method must be either "wallet" or "bank" when "both" are available',
      400
    );
  }

  const paymentDetails = (tx.paymentDetails ?? {}) as Record<string, unknown>;
  const detailWallet =
    paymentDetails.wallet && typeof paymentDetails.wallet === "object"
      ? (paymentDetails.wallet as Record<string, unknown>)
      : null;
  const detailBank =
    paymentDetails.bank && typeof paymentDetails.bank === "object"
      ? (paymentDetails.bank as Record<string, unknown>)
      : null;

  if (normalizedMethod === "wallet") {
    const cleanWalletId = walletId ? String(walletId).trim() : "";
    if (!cleanWalletId) {
      throw new AppError(
        "walletId is required for wallet payment submissions",
        400
      );
    }
    const assignedWalletId = String(
      paymentDetails.walletId ?? detailWallet?.walletId ?? detailWallet?.id ?? ""
    );
    const assignedWalletIdentifier = String(
      paymentDetails.walletIdentifier ?? ""
    );
    const matchesAssigned =
      (assignedWalletId &&
        assignedWalletId.toLowerCase() === cleanWalletId.toLowerCase()) ||
      (assignedWalletIdentifier &&
        assignedWalletIdentifier.toLowerCase() === cleanWalletId.toLowerCase());
    const matchesVendorWallets = tx.vendor?.wallets.some(
      (w) => w.walletId.toLowerCase() === cleanWalletId.toLowerCase()
    );
    if (!matchesAssigned && !matchesVendorWallets) {
      throw new AppError(
        "Submitted walletId does not match the assigned vendor wallet",
        400
      );
    }
  }

  if (normalizedMethod === "bank") {
    const cleanBankId = bankId ? String(bankId).trim() : "";
    if (!cleanBankId) {
      throw new AppError(
        "bankId or bank account number is required for bank payment submissions",
        400
      );
    }
    const assignedAccountNo = String(
      paymentDetails.accountNumber ?? detailBank?.accountNumber ?? ""
    );
    const assignedBankId = String(
      paymentDetails.bankId ?? detailBank?.id ?? ""
    );
    const matchesAssigned =
      (assignedAccountNo && assignedAccountNo === cleanBankId) ||
      (assignedBankId && assignedBankId === cleanBankId);
    const matchesVendorBanks = tx.vendor?.bankAccounts.some(
      (b) => b.accountNumber === cleanBankId || b.id === cleanBankId
    );
    if (!matchesAssigned && !matchesVendorBanks) {
      throw new AppError(
        "Submitted bankId does not match the assigned vendor bank account",
        400
      );
    }
  }

  const existingExternalTx = await prisma.clientTransaction.findFirst({
    where: {
      externalTransactionId: cleanExternalTxId,
      id: { not: tx.id },
      status: {
        in: ["APPROVED", "COMPLETED", "AWAITING_VENDOR_VERIFICATION"],
      },
    },
  });
  if (existingExternalTx) {
    throw new AppError(
      "This external transaction reference (UTR/TxID) has already been submitted and must be unique",
      409
    );
  }

  const updated = await prisma.clientTransaction.update({
    where: { id: tx.id },
    data: {
      externalTransactionId: cleanExternalTxId,
      submittedAmount: numAmount,
      submittedWalletId: walletId ? String(walletId).trim() : null,
      submittedBankId: bankId ? String(bankId).trim() : null,
      submittedAt: new Date(),
      status: "AWAITING_VENDOR_VERIFICATION",
      allocationStatus: "PAYMENT_SUBMITTED",
    },
  });

  await logAction({
    actor: clientId,
    actorRole: "client",
    action: "CLIENT_PAYMENT_DETAILS_SUBMITTED",
    targetType: "ClientTransaction",
    targetId: updated.id,
    metadata: {
      transactionId: updated.transactionId,
      externalTransactionId: updated.externalTransactionId,
      submittedAmount: numAmount,
      paymentMethod: normalizedMethod,
      vendorId: updated.vendorId,
    },
    ipAddress,
  });

  if (updated.vendorId) {
    await recordVendorActivity({
      vendorId: updated.vendorId,
      actorId: clientId,
      actorRole: "client",
      eventType: "CLIENT_PAYMENT_SUBMITTED",
      summary: `Customer submitted payment proof for ${updated.transactionId} (₹${numAmount.toLocaleString("en-IN")}, UTR: ${updated.externalTransactionId})`,
      entityType: "CLIENT_TRANSACTION",
      entityId: updated.id,
      newValue: { status: updated.status, submittedAmount: numAmount },
      ipAddress,
    });
  }

  await recordFinancialAudit({
    entityType: "CLIENT_TRANSACTION",
    entityId: updated.id,
    referenceCode: updated.transactionId,
    vendorId: updated.vendorId,
    clientId,
    orderId: updated.transactionId,
    eventType: "CLIENT_PAYMENT_DETAILS_SUBMITTED",
    financialStatus: "PROOF_SUBMITTED",
    requestedAmount: updated.requestedAmount,
    executedAmount: numAmount,
    paymentMethod: normalizedMethod,
    transactionReference: updated.externalTransactionId,
    actorId: clientId,
    actorRole: "client",
    newState: { status: updated.status, submittedAmount: numAmount },
    ipAddress,
  });

  if (updated.vendorId) {
    emitRealtimeEvent({
      event: "client_payment:updated",
      vendorId: updated.vendorId,
      payload: {
        action: "payment_submitted",
        transactionId: updated.transactionId,
        status: updated.status,
        amount: numAmount,
      },
    });
    void sendNotificationToUser({
      ownerRole: "vendor",
      userId: updated.vendorId,
      category: "payment",
      type: "payment_received",
      title: "Payment Received — Action Required",
      body: `₹${numAmount.toLocaleString("en-IN")} payment proof submitted (UTR: ${updated.externalTransactionId ?? "N/A"}) for ${updated.transactionId}. Tap to verify & settle.`,
      screen: "/(vendor)/statement",
      channelId: "payments",
      priority: "high",
      data: {
        transactionId: updated.transactionId,
        externalTransactionId: updated.externalTransactionId,
        amount: numAmount,
      },
    });
  }

  return {
    success: true,
    message:
      "Payment details submitted successfully. Awaiting vendor verification.",
    data: {
      transactionId: updated.transactionId,
      externalTransactionId: updated.externalTransactionId,
      amount: numAmount,
      paymentMethod: normalizedMethod,
      status: updated.status,
      submittedAt: updated.submittedAt,
    },
  };
};

export const getVendorPaymentRequests = async (
  vendorId: string,
  query: { page?: unknown; limit?: unknown; status?: unknown } = {}
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );

  const where: Prisma.ClientTransactionWhereInput = { vendorId };
  if (typeof query.status === "string" && query.status !== "all") {
    where.status = query.status as ClientTransactionStatus;
  }

  const [transactions, total] = await Promise.all([
    prisma.clientTransaction.findMany({
      where,
      orderBy: { updatedAt: "desc" },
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
          },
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

export const getVendorPaymentById = async (
  paymentId: string,
  vendorId: string
) => {
  const tx = await prisma.clientTransaction.findFirst({
    where: buildPaymentLookupWhere(paymentId, vendorId),
    include: {
      client: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          mobile: true,
        },
      },
    },
  });

  if (!tx) {
    throw new AppError(
      "Payment transaction not found or access unauthorized",
      404
    );
  }
  return tx;
};

export const vendorApprovePayment = async (
  paymentId: string,
  vendorId: string,
  ipAddress: string | null = null
) => {
  const result = await runTransaction(async (trx) => {
    const tx = await trx.clientTransaction.findFirst({
      where: buildPaymentLookupWhere(paymentId, vendorId),
    });

    if (!tx) {
      throw new AppError(
        "Payment transaction not found or access unauthorized",
        404
      );
    }
    if (tx.status === "APPROVED" || tx.status === "COMPLETED") {
      throw new AppError(
        "This payment transaction has already been approved and settled",
        400
      );
    }
    if (tx.status === "REJECTED") {
      throw new AppError(
        "This payment transaction was rejected and cannot be approved",
        400
      );
    }
    if (
      ![
        "AWAITING_VENDOR_VERIFICATION",
        "PAYMENT_SUBMITTED",
        "ASSIGNED",
        "ALLOCATED",
      ].includes(tx.status)
    ) {
      throw new AppError(
        `Cannot approve transaction with status "${tx.status}"`,
        400
      );
    }

    const approvedAmount =
      tx.submittedAmount > 0
        ? tx.submittedAmount
        : tx.allocatedAmount || tx.requestedAmount;
    if (!approvedAmount || approvedAmount <= 0) {
      throw new AppError("Invalid approved amount", 400);
    }

    const settledAt = new Date();
    const claim = await trx.clientTransaction.updateMany({
      where: {
        id: tx.id,
        vendorId,
        status: {
          in: [
            "AWAITING_VENDOR_VERIFICATION",
            "PAYMENT_SUBMITTED",
            "ASSIGNED",
            "ALLOCATED",
          ],
        },
      },
      data: {
        status: "APPROVED",
        allocationStatus: "COMPLETED",
        approvedAmount,
        approvedAt: settledAt,
        approvedBy: vendorId,
      },
    });
    if (claim.count !== 1) {
      throw new AppError(
        "This payment transaction has already been approved or settled",
        409
      );
    }

    const tierInfo = await getVendorEffectiveCommission(vendorId, trx);
    const commissionPercentage = Number(tierInfo.commissionPercentage) || 0;
    const commissionAmount = Number(
      ((approvedAmount * commissionPercentage) / 100).toFixed(2)
    );

    const vendorWallet = await getOrCreateVendorWallet(vendorId, trx);
    const vendorPreviousBalance = vendorWallet.balance;
    const vendorPreviousCommission = vendorWallet.commissionBalance;

    const updatedWallet = await trx.vendorWallet.update({
      where: { id: vendorWallet.id },
      data: {
        commissionBalance: { increment: commissionAmount },
        totalCommissionEarned: { increment: commissionAmount },
      },
    });

    const client = await trx.clientAccount.findUnique({
      where: { id: tx.clientId },
    });
    if (!client) {
      throw new AppError("Client account not found", 404);
    }

    const clientPreviousBalance = client.balance;
    const updatedClient = await trx.clientAccount.update({
      where: { id: client.id },
      data: { balance: { increment: approvedAmount } },
    });

    await trx.clientWalletTransaction.create({
      data: {
        transactionNumber: generateTransactionNumber("CLTX"),
        clientId: client.id,
        clientTxId: tx.id,
        transactionType: "PAYMENT_RECEIVED",
        amount: approvedAmount,
        balanceBefore: clientPreviousBalance,
        balanceAfter: updatedClient.balance,
        description: `Payment of ₹${approvedAmount.toLocaleString("en-IN")} received and verified (TxID: ${tx.transactionId})`,
      },
    });

    await trx.walletTransaction.create({
      data: {
        transactionNumber: generateTransactionNumber("COMM"),
        vendorId,
        walletId: vendorWallet.id,
        transactionType: "COMMISSION_CREDIT",
        amount: commissionAmount,
        balanceBefore: vendorPreviousCommission,
        balanceAfter: updatedWallet.commissionBalance,
        referenceType: "ClientTransaction",
        referenceId: tx.transactionId,
        description: `Commission (${commissionPercentage}% - ${tierInfo.tierName}) earned on client payment ${tx.transactionId}`,
        createdBy: "vendor",
      },
    });

    const updatedTx = await trx.clientTransaction.update({
      where: { id: tx.id },
      data: {
        tierAtTransaction: tierInfo.tierName,
        commissionPercentage,
        commissionAmount,
        financialSettlement: {
          vendorPreviousBalance,
          vendorNewBalance: updatedWallet.balance,
          clientPreviousBalance,
          clientNewBalance: updatedClient.balance,
          vendorPreviousCommission,
          vendorNewCommission: updatedWallet.commissionBalance,
          commissionPercentage,
          commissionAmount,
          approvedAmount,
          settledAt: settledAt.toISOString(),
        },
      },
    });

    await logAction({
      actor: vendorId,
      actorRole: "vendor",
      action: "VENDOR_PAYMENT_APPROVED_AND_SETTLED",
      targetType: "ClientTransaction",
      targetId: tx.id,
      metadata: {
        transactionId: tx.transactionId,
        externalTransactionId: tx.externalTransactionId,
        approvedAmount,
        commissionPercentage,
        commissionAmount,
        clientId: client.id,
        clientBalanceAfter: updatedClient.balance,
        vendorCommissionAfter: updatedWallet.commissionBalance,
      },
      ipAddress,
      db: trx,
    });

    await recordVendorActivity({
      vendorId,
      actorId: vendorId,
      actorRole: "vendor",
      eventType: "ORDER_PAYMENT_APPROVED",
      summary: `Approved customer payment ${tx.transactionId} (₹${approvedAmount.toLocaleString("en-IN")}, earned ₹${commissionAmount.toLocaleString("en-IN")} commission)`,
      entityType: "CLIENT_TRANSACTION",
      entityId: tx.id,
      newValue: {
        status: "APPROVED",
        approvedAmount,
        commissionAmount,
        vendorCommissionAfter: updatedWallet.commissionBalance,
      },
      ipAddress,
      db: trx,
    });

    await recordFinancialAudit({
      entityType: "CLIENT_TRANSACTION",
      entityId: tx.id,
      referenceCode: tx.transactionId,
      vendorId,
      clientId: client.id,
      orderId: tx.transactionId,
      eventType: "VENDOR_PAYMENT_APPROVED_AND_SETTLED",
      financialStatus: "RECONCILIATION_COMPLETE",
      requestedAmount: tx.requestedAmount,
      approvedAmount,
      executedAmount: approvedAmount,
      transactionReference: tx.externalTransactionId,
      actorId: vendorId,
      actorRole: "vendor",
      newState: {
        status: "APPROVED",
        commissionAmount,
        clientBalanceAfter: updatedClient.balance,
      },
      ipAddress,
      db: trx,
    });

    const outboxKeys = await enqueueOutboxNotifications(trx, [
      {
        ownerRole: "vendor",
        userId: vendorId,
        category: "wallet",
        type: "commission_credited",
        title: "Amount Credited",
        body: `₹${commissionAmount.toLocaleString("en-IN")} has been credited to your wallet. Available balance: ₹${updatedWallet.commissionBalance.toLocaleString("en-IN")}. Ref: ${tx.transactionId}.`,
        screen: "/(vendor)/commission",
        channelId: "payments",
        priority: "high",
        relatedTransactionId: tx.transactionId,
        idempotencyKey: `vendor_comm_credit:${tx.id}`,
        data: {
          transactionId: tx.transactionId,
          approvedAmount,
          commissionAmount,
          commissionBalance: updatedWallet.commissionBalance,
        },
      },
      {
        ownerRole: "client",
        userId: client.id,
        category: "wallet",
        type: "client_payment_credited",
        title: "Amount Credited",
        body: `₹${approvedAmount.toLocaleString("en-IN")} has been credited to your wallet. Available balance: ₹${updatedClient.balance.toLocaleString("en-IN")}. Ref: ${tx.transactionId}.`,
        screen: "/dashboard",
        channelId: "payments",
        priority: "high",
        relatedTransactionId: tx.transactionId,
        idempotencyKey: `client_pay_credit:${tx.id}`,
        data: {
          transactionId: tx.transactionId,
          approvedAmount,
          balance: updatedClient.balance,
        },
      },
    ]);

    return {
      success: true,
      message:
        "Payment verified and approved successfully. Funds settled atomically.",
      data: {
        transactionId: updatedTx.transactionId,
        externalTransactionId: updatedTx.externalTransactionId,
        status: updatedTx.status,
        approvedAmount,
        commissionPercentage,
        commissionAmount,
        clientNewBalance: updatedClient.balance,
        vendorCommissionBalance: updatedWallet.commissionBalance,
        approvedAt: updatedTx.approvedAt,
        outboxKeys,
      },
    };
  });

  emitRealtimeEvent({
    event: "client_payment:updated",
    vendorId,
    payload: {
      action: "approved",
      transactionId: result.data.transactionId,
      status: result.data.status,
      approvedAmount: result.data.approvedAmount,
      commissionAmount: result.data.commissionAmount,
    },
  });
  emitRealtimeEvent({
    event: "wallet:updated",
    vendorId,
    payload: {
      action: "commission_earned",
      commissionAmount: result.data.commissionAmount,
      vendorCommissionBalance: result.data.vendorCommissionBalance,
    },
  });
  void flushNotificationOutboxByKeys(result.data.outboxKeys);

  return {
    success: result.success,
    message: result.message,
    data: {
      transactionId: result.data.transactionId,
      externalTransactionId: result.data.externalTransactionId,
      status: result.data.status,
      approvedAmount: result.data.approvedAmount,
      commissionPercentage: result.data.commissionPercentage,
      commissionAmount: result.data.commissionAmount,
      clientNewBalance: result.data.clientNewBalance,
      vendorCommissionBalance: result.data.vendorCommissionBalance,
      approvedAt: result.data.approvedAt,
    },
  };
};

export const vendorRejectPayment = async (
  paymentId: string,
  vendorId: string,
  rejectionReason: string | null = null,
  ipAddress: string | null = null
) => {
  const result = await runTransaction(async (trx) => {
    const tx = await trx.clientTransaction.findFirst({
      where: buildPaymentLookupWhere(paymentId, vendorId),
    });

    if (!tx) {
      throw new AppError(
        "Payment transaction not found or access unauthorized",
        404
      );
    }
    if (tx.status === "APPROVED" || tx.status === "COMPLETED") {
      throw new AppError(
        "This payment transaction has already been approved and settled; it cannot be rejected",
        400
      );
    }
    if (tx.status === "REJECTED") {
      throw new AppError(
        "This payment transaction has already been rejected",
        400
      );
    }

    const reason = rejectionReason?.trim() || "Payment not received in vendor account";
    const refundAmount =
      tx.allocatedAmount > 0 ? tx.allocatedAmount : tx.requestedAmount;
    const rejectedAt = new Date();

    const claim = await trx.clientTransaction.updateMany({
      where: {
        id: tx.id,
        vendorId,
        status: {
          notIn: ["APPROVED", "COMPLETED", "REJECTED"],
        },
      },
      data: {
        status: "REJECTED",
        allocationStatus: "FAILED",
        rejectedAt,
        rejectedBy: vendorId,
        rejectionReason: reason,
      },
    });
    if (claim.count !== 1) {
      throw new AppError(
        "This payment transaction has already been processed",
        409
      );
    }

    let refundBalanceAfter: number | null = null;
    if (refundAmount > 0) {
      const wallet = await getOrCreateVendorWallet(vendorId, trx);
      const nextTransacted = Math.max(0, wallet.totalClientTransacted - refundAmount);
      const refundedWallet = await trx.vendorWallet.update({
        where: { id: wallet.id },
        data: {
          balance: { increment: refundAmount },
          totalClientTransacted: nextTransacted,
        },
      });
      refundBalanceAfter = Math.max(
        0,
        refundedWallet.balance - refundedWallet.lockedBalance
      );
    }

    const updatedTx = await trx.clientTransaction.findUniqueOrThrow({
      where: { id: tx.id },
    });

    await logAction({
      actor: vendorId,
      actorRole: "vendor",
      action: "VENDOR_PAYMENT_REJECTED",
      targetType: "ClientTransaction",
      targetId: tx.id,
      metadata: {
        transactionId: tx.transactionId,
        externalTransactionId: tx.externalTransactionId,
        rejectedAmount: refundAmount,
        reason,
      },
      ipAddress,
      db: trx,
    });

    await recordVendorActivity({
      vendorId,
      actorId: vendorId,
      actorRole: "vendor",
      eventType: "ORDER_PAYMENT_REJECTED",
      summary: `Rejected customer payment ${tx.transactionId}: ${reason}`,
      entityType: "CLIENT_TRANSACTION",
      entityId: tx.id,
      newValue: { status: "REJECTED", refundAmount, reason },
      ipAddress,
      db: trx,
    });

    await recordFinancialAudit({
      entityType: "CLIENT_TRANSACTION",
      entityId: tx.id,
      referenceCode: tx.transactionId,
      vendorId,
      clientId: tx.clientId,
      orderId: tx.transactionId,
      eventType: "VENDOR_PAYMENT_REJECTED",
      financialStatus: "REJECTED",
      requestedAmount: tx.requestedAmount,
      executedAmount: refundAmount,
      transactionReference: tx.externalTransactionId,
      reason,
      actorId: vendorId,
      actorRole: "vendor",
      newState: { status: "REJECTED", refundAmount },
      ipAddress,
      db: trx,
    });

    const outboxKeys = await enqueueOutboxNotifications(trx, [
      ...(refundAmount > 0 && refundBalanceAfter !== null
        ? [
            {
              ownerRole: "vendor" as const,
              userId: vendorId,
              category: "wallet" as const,
              type: "wallet_credited",
              title: "Amount Credited",
              body: `₹${refundAmount.toLocaleString("en-IN")} has been credited to your wallet. Available balance: ₹${refundBalanceAfter.toLocaleString("en-IN")}. Ref: ${updatedTx.transactionId} (Refund).`,
              screen: "/(vendor)/statement",
              channelId: "payments",
              priority: "high" as const,
              relatedTransactionId: updatedTx.transactionId,
              idempotencyKey: `client_pay_refund:${tx.id}`,
              data: {
                transactionId: updatedTx.transactionId,
                amount: refundAmount,
                balance: refundBalanceAfter,
                reason,
              },
            },
          ]
        : []),
      {
        ownerRole: "client",
        userId: updatedTx.clientId,
        category: "payment",
        type: "client_payment_rejected",
        title: "Payment Request Rejected",
        body: `Your payment ${updatedTx.transactionId} (₹${refundAmount.toLocaleString("en-IN")}) was rejected by the vendor. Reason: ${reason}.`,
        screen: "/transactions",
        channelId: "admin_updates",
        priority: "high",
        relatedTransactionId: updatedTx.transactionId,
        idempotencyKey: `client_pay_rejected:${tx.id}`,
        data: {
          transactionId: updatedTx.transactionId,
          amount: refundAmount,
          rejectionReason: reason,
        },
      },
    ]);

    return {
      success: true,
      message: "Payment rejected successfully. Reserved vendor funds restored.",
      outboxKeys,
      data: {
        transactionId: updatedTx.transactionId,
        status: updatedTx.status,
        rejectionReason: reason,
        rejectedAt: updatedTx.rejectedAt,
      },
    };
  });

  emitRealtimeEvent({
    event: "client_payment:updated",
    vendorId,
    payload: {
      action: "rejected",
      transactionId: result.data.transactionId,
      status: result.data.status,
    },
  });
  emitRealtimeEvent({
    event: "wallet:updated",
    vendorId,
    payload: {
      action: "funds_restored",
    },
  });
  void flushNotificationOutboxByKeys(result.outboxKeys);

  return {
    success: result.success,
    message: result.message,
    data: result.data,
  };
};

export const getClientBalanceAndHistory = async (
  clientId: string,
  query: { page?: unknown; limit?: unknown } = {}
) => {
  const client = await prisma.clientAccount.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      balance: true,
      firstName: true,
      lastName: true,
      email: true,
    },
  });
  if (!client) {
    throw new AppError("Client not found", 404);
  }

  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );

  const [ledgerTransactions, totalLedger, approvedTxs] = await Promise.all([
    prisma.clientWalletTransaction.findMany({
      where: { clientId },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.clientWalletTransaction.count({ where: { clientId } }),
    prisma.clientTransaction.findMany({
      where: { clientId, status: { in: ["APPROVED", "COMPLETED"] } },
      select: {
        approvedAmount: true,
        submittedAmount: true,
        requestedAmount: true,
      },
    }),
  ]);

  const totalEarnings = approvedTxs.reduce(
    (sum, item) =>
      sum + (item.approvedAmount || item.submittedAmount || item.requestedAmount || 0),
    0
  );

  return {
    balance: client.balance,
    totalEarnings,
    totalWithdrawn: 0,
    currency: "INR",
    client: {
      id: client.id,
      name: `${client.firstName} ${client.lastName}`,
      email: client.email,
    },
    ledger: {
      transactions: ledgerTransactions,
      pagination: {
        total: totalLedger,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(totalLedger / limit)),
      },
    },
  };
};
