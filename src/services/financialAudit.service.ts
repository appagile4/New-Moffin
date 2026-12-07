import type {
  FinancialEntityType,
  FinancialTimelineStatus,
  Prisma,
} from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import {
  actorHasPermission,
  type SupportPrincipalContext,
} from "../middleware/supportAuthMiddleware.js";
import { isValidUuid } from "../middleware/vendorAdminMiddleware.js";
import { emitRealtimeEvent } from "../realtime/socketServer.js";
import { runTransaction } from "../utils/dbTransaction.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";
import { logAction } from "./audit.service.js";
import {
  createSupportNotification,
  notifyEligibleSupportStaff,
  notifySuperAdminsSupportEvent,
} from "./supportNotification.service.js";

export interface RecordVendorActivityInput {
  vendorId: string;
  actorId: string;
  actorRole: string;
  actorName?: string | null;
  eventType: string;
  summary: string;
  entityType: string;
  entityId: string;
  previousValue?: unknown;
  newValue?: unknown;
  attachmentUrl?: string | null;
  ipAddress?: string | null;
  db?: Prisma.TransactionClient;
}

export const recordVendorActivity = async (
  input: RecordVendorActivityInput
): Promise<void> => {
  try {
    const db = input.db ?? prisma;
    await db.vendorActivityLog.create({
      data: {
        vendorId: input.vendorId,
        actorId: String(input.actorId || "system"),
        actorRole: String(input.actorRole || "system"),
        actorName: input.actorName ?? null,
        eventType: input.eventType,
        summary: input.summary,
        entityType: input.entityType,
        entityId: String(input.entityId || "unknown"),
        previousValue:
          input.previousValue !== undefined
            ? (input.previousValue as Prisma.InputJsonValue)
            : undefined,
        newValue:
          input.newValue !== undefined
            ? (input.newValue as Prisma.InputJsonValue)
            : undefined,
        attachmentUrl: input.attachmentUrl ?? null,
        ipAddress: input.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.warn(
      "[VendorActivityLog] Non-fatal write skipped:",
      err instanceof Error ? err.message : err
    );
  }
};

export interface RecordFinancialAuditInput {
  entityType: FinancialEntityType;
  entityId: string;
  referenceCode: string;
  vendorId?: string | null;
  clientId?: string | null;
  orderId?: string | null;
  eventType: string;
  financialStatus: FinancialTimelineStatus;
  requestedAmount?: number | null;
  approvedAmount?: number | null;
  executedAmount?: number | null;
  paymentMethod?: string | null;
  transactionReference?: string | null;
  proofUrl?: string | null;
  reason?: string | null;
  actorId: string;
  actorRole: string;
  actorName?: string | null;
  previousState?: unknown;
  newState?: unknown;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  syncReconciliation?: boolean;
  db?: Prisma.TransactionClient;
}

export const recordFinancialAudit = async (
  input: RecordFinancialAuditInput
): Promise<void> => {
  try {
    const db = input.db ?? prisma;
    await db.financialAuditLog.create({
      data: {
        entityType: input.entityType,
        entityId: String(input.entityId),
        referenceCode: input.referenceCode,
        vendorId: input.vendorId ?? null,
        clientId: input.clientId ?? null,
        orderId: input.orderId ?? null,
        eventType: input.eventType,
        financialStatus: input.financialStatus,
        requestedAmount: input.requestedAmount ?? null,
        approvedAmount: input.approvedAmount ?? null,
        executedAmount: input.executedAmount ?? null,
        paymentMethod: input.paymentMethod ?? null,
        transactionReference: input.transactionReference ?? null,
        proofUrl: input.proofUrl ?? null,
        reason: input.reason ?? null,
        actorId: String(input.actorId || "system"),
        actorRole: String(input.actorRole || "system"),
        actorName: input.actorName ?? null,
        previousState:
          input.previousState !== undefined
            ? (input.previousState as Prisma.InputJsonValue)
            : undefined,
        newState:
          input.newState !== undefined
            ? (input.newState as Prisma.InputJsonValue)
            : undefined,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
        ipAddress: input.ipAddress ?? null,
      },
    });

    if (input.syncReconciliation !== false) {
      await db.paymentReconciliation.upsert({
        where: {
          entityType_entityId: {
            entityType: input.entityType,
            entityId: String(input.entityId),
          },
        },
        create: {
          entityType: input.entityType,
          entityId: String(input.entityId),
          referenceCode: input.referenceCode,
          vendorId: input.vendorId ?? null,
          clientId: input.clientId ?? null,
          requestedAmount: Number(input.requestedAmount ?? 0),
          approvedAmount: input.approvedAmount ?? null,
          executedAmount: input.executedAmount ?? null,
          paymentMethod: input.paymentMethod ?? null,
          transactionReference: input.transactionReference ?? null,
          executionProofUrl: input.proofUrl ?? null,
          financialStatus: input.financialStatus,
          ...(input.financialStatus === "APPROVED" || input.financialStatus === "UNDER_REVIEW"
            ? {
                reviewedByActorId: input.actorId,
                reviewedByRole: input.actorRole,
                reviewedAt: new Date(),
              }
            : {}),
          ...(input.financialStatus === "PAYMENT_SENT" ||
          input.financialStatus === "AWAITING_VENDOR_CONFIRMATION"
            ? {
                executedByActorId: input.actorId,
                executedByRole: input.actorRole,
                executedAt: new Date(),
              }
            : {}),
          ...(input.financialStatus === "VENDOR_CONFIRMED"
            ? {
                vendorConfirmedById: input.actorId,
                vendorConfirmedAt: new Date(),
              }
            : {}),
          ...(input.financialStatus === "CONFIRMATION_DISPUTED"
            ? {
                vendorDisputeReason: input.reason ?? "Discrepancy reported",
              }
            : {}),
          ...(input.financialStatus === "RECONCILIATION_COMPLETE"
            ? {
                reconciledByAdminId: input.actorId,
                reconciledAt: new Date(),
              }
            : {}),
        },
        update: {
          referenceCode: input.referenceCode,
          financialStatus: input.financialStatus,
          ...(input.approvedAmount !== undefined && input.approvedAmount !== null
            ? { approvedAmount: input.approvedAmount }
            : {}),
          ...(input.executedAmount !== undefined && input.executedAmount !== null
            ? { executedAmount: input.executedAmount }
            : {}),
          ...(input.paymentMethod ? { paymentMethod: input.paymentMethod } : {}),
          ...(input.transactionReference
            ? { transactionReference: input.transactionReference }
            : {}),
          ...(input.proofUrl ? { executionProofUrl: input.proofUrl } : {}),
          ...(input.financialStatus === "APPROVED"
            ? {
                reviewedByActorId: input.actorId,
                reviewedByRole: input.actorRole,
                reviewedAt: new Date(),
              }
            : {}),
          ...(input.financialStatus === "REJECTED" && input.reason
            ? { rejectionReason: input.reason }
            : {}),
          ...(input.financialStatus === "PAYMENT_SENT" ||
          input.financialStatus === "AWAITING_VENDOR_CONFIRMATION"
            ? {
                executedByActorId: input.actorId,
                executedByRole: input.actorRole,
                executedAt: new Date(),
              }
            : {}),
          ...(input.financialStatus === "VENDOR_CONFIRMED"
            ? {
                vendorConfirmedById: input.actorId,
                vendorConfirmedAt: new Date(),
              }
            : {}),
          ...(input.financialStatus === "CONFIRMATION_DISPUTED"
            ? {
                vendorDisputeReason: input.reason ?? "Discrepancy reported",
              }
            : {}),
          ...(input.financialStatus === "RECONCILIATION_COMPLETE"
            ? {
                reconciledByAdminId: input.actorId,
                reconciledAt: new Date(),
                reconciliationNotes: input.reason ?? undefined,
              }
            : {}),
        },
      });
    }

    if (!input.db) {
      emitRealtimeEvent({
        event: "financial_audit:updated",
        payload: {
          entityType: input.entityType,
          entityId: input.entityId,
          referenceCode: input.referenceCode,
          financialStatus: input.financialStatus,
        },
        vendorId: input.vendorId ?? undefined,
        clientId: input.clientId ?? undefined,
        includeAdmins: true,
        includeSupportStaff: true,
      });
    }
  } catch (err) {
    console.warn(
      "[FinancialAuditLog] Non-fatal write skipped:",
      err instanceof Error ? err.message : err
    );
  }
};

const mapTopUpStatusToFinancialStatus = (
  status: string
): FinancialTimelineStatus => {
  switch (status) {
    case "AWAITING_PAYMENT":
      return "UNDER_REVIEW";
    case "PAYMENT_SUBMITTED":
      return "PROOF_SUBMITTED";
    case "COMPLETED":
    case "APPROVED":
      return "RECONCILIATION_COMPLETE";
    case "REJECTED":
    case "CANCELLED":
      return "REJECTED";
    default:
      return "REQUESTED";
  }
};

const mapWithdrawalStatusToFinancialStatus = (
  status: string
): FinancialTimelineStatus => {
  switch (status) {
    case "PAYMENT_SENT_BY_ADMIN":
      return "AWAITING_VENDOR_CONFIRMATION";
    case "APPROVED":
      return "VENDOR_CONFIRMED";
    case "REJECTED":
      return "CONFIRMATION_DISPUTED";
    default:
      return "REQUESTED";
  }
};

let backfillDone = false;

export const ensureBackfilledFinancialReconciliations = async () => {
  if (backfillDone) return;
  const existingCount = await prisma.paymentReconciliation.count();
  if (existingCount > 0) {
    backfillDone = true;
    return;
  }

  const [topUps, vendorWithdrawals, clientWithdrawals] = await Promise.all([
    prisma.topUpRequest.findMany({
      take: 100,
      orderBy: { createdAt: "desc" },
      include: { confirmations: { orderBy: { createdAt: "desc" }, take: 1 } },
    }),
    prisma.vendorWithdrawal.findMany({ take: 100, orderBy: { createdAt: "desc" } }),
    prisma.clientWithdrawal.findMany({ take: 100, orderBy: { createdAt: "desc" } }),
  ]);

  const rows: Prisma.PaymentReconciliationCreateManyInput[] = [];
  for (const tu of topUps) {
    const conf = tu.confirmations?.[0];
    rows.push({
      entityType: "TOP_UP",
      entityId: tu.id,
      referenceCode: tu.topUpId,
      vendorId: tu.vendorId,
      requestedAmount: tu.requestedAmount,
      approvedAmount:
        (tu.adminResponse as { approvedAmount?: number } | null)?.approvedAmount ??
        null,
      executedAmount: conf?.amountPaid ?? null,
      paymentMethod: tu.preferredPaymentMethod,
      transactionReference: conf?.transactionId ?? null,
      executionProofUrl: conf?.paymentProof ?? null,
      financialStatus: mapTopUpStatusToFinancialStatus(tu.status),
      createdAt: tu.createdAt,
    });
  }

  for (const vw of vendorWithdrawals) {
    const adminMeta = (vw.adminPaymentDetails ?? {}) as Record<string, unknown>;
    rows.push({
      entityType: "VENDOR_WITHDRAWAL",
      entityId: vw.id,
      referenceCode: vw.withdrawalId,
      vendorId: vw.vendorId,
      requestedAmount: vw.amount,
      approvedAmount: vw.amount,
      executedAmount:
        typeof adminMeta.paidAmount === "number" ? adminMeta.paidAmount : null,
      paymentMethod: vw.destinationType,
      transactionReference:
        typeof adminMeta.transactionId === "string"
          ? adminMeta.transactionId
          : null,
      executionProofUrl:
        typeof adminMeta.paymentProof === "string"
          ? adminMeta.paymentProof
          : null,
      financialStatus: mapWithdrawalStatusToFinancialStatus(vw.status),
      reviewedByActorId:
        typeof adminMeta.paidBy === "string" ? adminMeta.paidBy : null,
      executedByActorId:
        typeof adminMeta.paidBy === "string" ? adminMeta.paidBy : null,
      createdAt: vw.createdAt,
    });
  }

  for (const cw of clientWithdrawals) {
    const adminMeta = (cw.adminPaymentDetails ?? {}) as Record<string, unknown>;
    rows.push({
      entityType: "CLIENT_WITHDRAWAL",
      entityId: cw.id,
      referenceCode: cw.withdrawalId,
      clientId: cw.clientId,
      requestedAmount: cw.amount,
      approvedAmount: cw.amount,
      executedAmount:
        typeof adminMeta.paidAmount === "number" ? adminMeta.paidAmount : null,
      paymentMethod: cw.destinationType,
      transactionReference:
        typeof adminMeta.transactionId === "string"
          ? adminMeta.transactionId
          : null,
      executionProofUrl:
        typeof adminMeta.paymentProof === "string"
          ? adminMeta.paymentProof
          : null,
      financialStatus: mapWithdrawalStatusToFinancialStatus(cw.status),
      createdAt: cw.createdAt,
    });
  }

  if (rows.length > 0) {
    await prisma.paymentReconciliation.createMany({
      data: rows,
      skipDuplicates: true,
    });
  }
  backfillDone = true;
};

export const listFinancialRequests = async (
  actor: SupportPrincipalContext,
  query: {
    page?: unknown;
    limit?: unknown;
    entityType?: unknown;
    financialStatus?: unknown;
    vendorId?: unknown;
    clientId?: unknown;
    search?: unknown;
  }
) => {
  if (
    actor.kind !== "super_admin" &&
    actor.kind !== "admin" &&
    !actorHasPermission(actor, "financial.view_requests") &&
    !actorHasPermission(actor, "vendor.view_transactions")
  ) {
    throw new AppError("Forbidden. Missing permission to view financial requests.", 403);
  }

  await ensureBackfilledFinancialReconciliations();

  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    25,
    100
  );

  const entityType =
    typeof query.entityType === "string" &&
    [
      "TOP_UP",
      "PAYMENT_CONFIRMATION",
      "VENDOR_WITHDRAWAL",
      "CLIENT_WITHDRAWAL",
      "CLIENT_TRANSACTION",
    ].includes(query.entityType.toUpperCase())
      ? (query.entityType.toUpperCase() as FinancialEntityType)
      : undefined;

  const financialStatus =
    typeof query.financialStatus === "string" &&
    query.financialStatus !== "all"
      ? (query.financialStatus.toUpperCase() as FinancialTimelineStatus)
      : undefined;

  const search = typeof query.search === "string" ? query.search.trim() : "";

  const where: Prisma.PaymentReconciliationWhereInput = {
    ...(entityType ? { entityType } : {}),
    ...(financialStatus ? { financialStatus } : {}),
    ...(typeof query.vendorId === "string" && isValidUuid(query.vendorId)
      ? { vendorId: query.vendorId }
      : {}),
    ...(typeof query.clientId === "string" && isValidUuid(query.clientId)
      ? { clientId: query.clientId }
      : {}),
    ...(search
      ? {
          OR: [
            { referenceCode: { contains: search, mode: "insensitive" } },
            { transactionReference: { contains: search, mode: "insensitive" } },
            {
              vendor: {
                OR: [
                  { firstName: { contains: search, mode: "insensitive" } },
                  { lastName: { contains: search, mode: "insensitive" } },
                  { email: { contains: search, mode: "insensitive" } },
                ],
              },
            },
          ],
        }
      : {}),
  };

  const [total, items, statusCounts] = await Promise.all([
    prisma.paymentReconciliation.count({ where }),
    prisma.paymentReconciliation.findMany({
      where,
      skip,
      take: limit,
      orderBy: { updatedAt: "desc" },
      include: {
        vendor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            currentTierDisplayName: true,
          },
        },
        client: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        ticket: {
          select: { id: true, ticketNumber: true, status: true, priority: true },
        },
      },
    }),
    prisma.paymentReconciliation.groupBy({
      by: ["financialStatus"],
      _count: { _all: true },
    }),
  ]);

  const canSeeProofs =
    actor.kind === "super_admin" ||
    actor.kind === "admin" ||
    actorHasPermission(actor, "financial.view_proofs") ||
    actorHasPermission(actor, "vendor.view_proofs");

  const sanitizedItems = items.map((item) => ({
    ...item,
    executionProofUrl: canSeeProofs ? item.executionProofUrl : null,
  }));

  return {
    requests: sanitizedItems,
    statusSummary: statusCounts.reduce<Record<string, number>>((acc, s) => {
      acc[s.financialStatus] = s._count._all;
      return acc;
    }, {}),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getFinancialRequestDetail = async (
  actor: SupportPrincipalContext,
  idOrEntityId: string
) => {
  await ensureBackfilledFinancialReconciliations();

  const recon = await prisma.paymentReconciliation.findFirst({
    where: {
      OR: [
        ...(isValidUuid(idOrEntityId)
          ? [{ id: idOrEntityId }, { entityId: idOrEntityId }]
          : []),
        { referenceCode: idOrEntityId },
      ],
    },
    include: {
      vendor: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          mobileNumber: true,
          verificationStatus: true,
          currentTierDisplayName: true,
        },
      },
      client: {
        select: { id: true, firstName: true, lastName: true, email: true, mobile: true },
      },
      ticket: {
        select: { id: true, ticketNumber: true, status: true, priority: true, title: true },
      },
    },
  });

  if (!recon) {
    throw new AppError("Financial request record not found.", 404);
  }

  // Enforce ownership or RBAC permission
  if (actor.kind === "vendor" && recon.vendorId !== actor.id) {
    throw new AppError("Forbidden.", 403);
  }
  if (actor.kind === "client" && recon.clientId !== actor.id) {
    throw new AppError("Forbidden.", 403);
  }
  if (
    actor.kind === "support_staff" &&
    !actorHasPermission(actor, "financial.view_requests") &&
    !actorHasPermission(actor, "vendor.view_transactions")
  ) {
    throw new AppError("Forbidden. Missing financial view permissions.", 403);
  }

  const canViewProofs =
    actor.kind === "super_admin" ||
    actor.kind === "admin" ||
    actor.kind === "vendor" ||
    actor.kind === "client" ||
    actorHasPermission(actor, "financial.view_proofs") ||
    actorHasPermission(actor, "vendor.view_proofs");

  const [timeline, sourceRecord] = await Promise.all([
    prisma.financialAuditLog.findMany({
      where: {
        OR: [
          { entityId: recon.entityId },
          { referenceCode: recon.referenceCode },
        ],
      },
      orderBy: { createdAt: "asc" },
    }),
    (async () => {
      if (recon.entityType === "TOP_UP" && isValidUuid(recon.entityId)) {
        return prisma.topUpRequest.findUnique({
          where: { id: recon.entityId },
          include: { confirmations: true },
        });
      }
      if (recon.entityType === "VENDOR_WITHDRAWAL" && isValidUuid(recon.entityId)) {
        return prisma.vendorWithdrawal.findUnique({ where: { id: recon.entityId } });
      }
      if (recon.entityType === "CLIENT_WITHDRAWAL" && isValidUuid(recon.entityId)) {
        return prisma.clientWithdrawal.findUnique({ where: { id: recon.entityId } });
      }
      if (recon.entityType === "CLIENT_TRANSACTION" && isValidUuid(recon.entityId)) {
        return prisma.clientTransaction.findUnique({ where: { id: recon.entityId } });
      }
      return null;
    })(),
  ]);

  return {
    reconciliation: {
      ...recon,
      executionProofUrl: canViewProofs ? recon.executionProofUrl : null,
    },
    timeline: timeline.map((ev) => ({
      ...ev,
      proofUrl: canViewProofs ? ev.proofUrl : null,
    })),
    sourceRecord,
  };
};

export const reviewFinancialRequest = async (
  actor: SupportPrincipalContext,
  idOrEntityId: string,
  payload: {
    decision?: unknown;
    approvedAmount?: unknown;
    notes?: unknown;
    rejectionReason?: unknown;
  },
  ipAddress: string | null = null
) => {
  if (
    actor.kind !== "super_admin" &&
    actor.kind !== "admin" &&
    !actorHasPermission(actor, "financial.review_requests")
  ) {
    throw new AppError(
      "Forbidden. Missing 'financial.review_requests' permission.",
      403
    );
  }

  const decision = String(payload.decision ?? "")
    .trim()
    .toUpperCase();
  if (decision !== "APPROVED" && decision !== "REJECTED") {
    throw new AppError("decision must be APPROVED or REJECTED.", 400);
  }

  const rejectionReason =
    typeof payload.rejectionReason === "string"
      ? payload.rejectionReason.trim()
      : "";
  const reviewNotes =
    typeof payload.notes === "string" ? payload.notes.trim() : "";

  if (decision === "REJECTED" && !rejectionReason) {
    throw new AppError("A rejectionReason is mandatory when rejecting a request.", 400);
  }

  await ensureBackfilledFinancialReconciliations();
  const recon = await prisma.paymentReconciliation.findFirst({
    where: {
      OR: [
        ...(isValidUuid(idOrEntityId)
          ? [{ id: idOrEntityId }, { entityId: idOrEntityId }]
          : []),
        { referenceCode: idOrEntityId },
      ],
    },
  });
  if (!recon) throw new AppError("Financial request not found.", 404);

  if (
    recon.financialStatus === "RECONCILIATION_COMPLETE" ||
    recon.financialStatus === "PAYMENT_SENT"
  ) {
    throw new AppError(
      `Cannot review request already in ${recon.financialStatus} state.`,
      400
    );
  }

  const approvedAmount =
    decision === "APPROVED"
      ? Number(payload.approvedAmount ?? recon.requestedAmount)
      : null;
  if (decision === "APPROVED" && (!Number.isFinite(approvedAmount) || (approvedAmount ?? 0) <= 0)) {
    throw new AppError("Approved amount must be positive.", 400);
  }

  // Note: approving a financial request sets APPROVED stage only — does NOT execute transfer or reconcile!
  const nextStatus: FinancialTimelineStatus =
    decision === "APPROVED" ? "APPROVED" : "REJECTED";

  const updated = await runTransaction(async (tx) => {
    const row = await tx.paymentReconciliation.update({
      where: { id: recon.id },
      data: {
        financialStatus: nextStatus,
        approvedAmount: approvedAmount ?? recon.approvedAmount,
        reviewedByActorId: actor.id,
        reviewedByRole: actor.kind,
        reviewedAt: new Date(),
        reviewNotes: reviewNotes || null,
        rejectionReason: decision === "REJECTED" ? rejectionReason : null,
      },
    });

    await recordFinancialAudit({
      entityType: recon.entityType,
      entityId: recon.entityId,
      referenceCode: recon.referenceCode,
      vendorId: recon.vendorId,
      clientId: recon.clientId,
      eventType:
        decision === "APPROVED"
          ? "FINANCIAL_REQUEST_APPROVED_FOR_EXECUTION"
          : "FINANCIAL_REQUEST_REJECTED",
      financialStatus: nextStatus,
      requestedAmount: recon.requestedAmount,
      approvedAmount: approvedAmount ?? recon.approvedAmount,
      paymentMethod: recon.paymentMethod,
      reason: decision === "REJECTED" ? rejectionReason : reviewNotes || null,
      actorId: actor.id,
      actorRole: actor.kind,
      actorName: actor.name,
      previousState: { financialStatus: recon.financialStatus },
      newState: {
        financialStatus: nextStatus,
        approvedAmount: approvedAmount ?? recon.approvedAmount,
      },
      ipAddress,
      syncReconciliation: false,
      db: tx,
    });

    if (recon.vendorId) {
      await recordVendorActivity({
        vendorId: recon.vendorId,
        actorId: actor.id,
        actorRole: actor.kind,
        actorName: actor.name,
        eventType:
          decision === "APPROVED"
            ? "FINANCIAL_REVIEW_APPROVED"
            : "FINANCIAL_REVIEW_REJECTED",
        summary:
          decision === "APPROVED"
            ? `${actor.name} approved review for ${recon.referenceCode}`
            : `${actor.name} rejected ${recon.referenceCode}: ${rejectionReason}`,
        entityType: recon.entityType,
        entityId: recon.entityId,
        previousValue: { status: recon.financialStatus },
        newValue: { status: nextStatus, approvedAmount },
        ipAddress,
        db: tx,
      });
    }

    await logAction({
      actor: actor.id,
      actorRole: actor.kind === "support_staff" ? "staff" : "super_admin",
      action: `FINANCIAL_REVIEW_${decision}`,
      targetType: "PaymentReconciliation",
      targetId: recon.id,
      metadata: {
        referenceCode: recon.referenceCode,
        approvedAmount,
        rejectionReason,
        reviewNotes,
      },
      ipAddress,
      db: tx,
    });

    return row;
  });

  emitRealtimeEvent({
    event: "financial_audit:updated",
    payload: {
      reconciliationId: updated.id,
      referenceCode: updated.referenceCode,
      financialStatus: updated.financialStatus,
    },
    vendorId: updated.vendorId ?? undefined,
    includeAdmins: true,
    includeSupportStaff: true,
  });

  return getFinancialRequestDetail(actor, updated.id);
};

export const executeFinancialPayment = async (
  actor: SupportPrincipalContext,
  idOrEntityId: string,
  payload: {
    transactionReference?: unknown;
    executedAmount?: unknown;
    paymentMethod?: unknown;
    proofUrl?: unknown;
    notes?: unknown;
  },
  ipAddress: string | null = null
) => {
  if (
    actor.kind !== "super_admin" &&
    actor.kind !== "admin" &&
    !actorHasPermission(actor, "financial.execute_payments")
  ) {
    throw new AppError(
      "Forbidden. Missing 'financial.execute_payments' permission.",
      403
    );
  }

  const transactionReference =
    typeof payload.transactionReference === "string"
      ? payload.transactionReference.trim()
      : "";
  if (!transactionReference) {
    throw new AppError("Unique payment transactionReference / UTR is required.", 400);
  }

  await ensureBackfilledFinancialReconciliations();
  const recon = await prisma.paymentReconciliation.findFirst({
    where: {
      OR: [
        ...(isValidUuid(idOrEntityId)
          ? [{ id: idOrEntityId }, { entityId: idOrEntityId }]
          : []),
        { referenceCode: idOrEntityId },
      ],
    },
  });
  if (!recon) throw new AppError("Financial request not found.", 404);

  // Strict Separation of Duties: Support staff who approved the review cannot self-execute the payout!
  if (
    actor.kind === "support_staff" &&
    recon.reviewedByActorId &&
    recon.reviewedByActorId === actor.id
  ) {
    throw new AppError(
      "Separation of duties violation: request reviewer cannot execute transfer for the same request.",
      403
    );
  }

  if (
    recon.financialStatus === "PAYMENT_SENT" ||
    recon.financialStatus === "AWAITING_VENDOR_CONFIRMATION" ||
    recon.financialStatus === "VENDOR_CONFIRMED" ||
    recon.financialStatus === "RECONCILIATION_COMPLETE"
  ) {
    throw new AppError(
      `Duplicate payment execution blocked: request is already ${recon.financialStatus}.`,
      409
    );
  }

  const executedAmount = Number(
    payload.executedAmount ?? recon.approvedAmount ?? recon.requestedAmount
  );
  if (!Number.isFinite(executedAmount) || executedAmount <= 0) {
    throw new AppError("executedAmount must be a positive number.", 400);
  }

  const proofUrl =
    typeof payload.proofUrl === "string" && payload.proofUrl.trim()
      ? payload.proofUrl.trim()
      : recon.executionProofUrl;
  const notes = typeof payload.notes === "string" ? payload.notes.trim() : "";

  const updated = await runTransaction(async (tx) => {
    const row = await tx.paymentReconciliation.update({
      where: { id: recon.id },
      data: {
        financialStatus: "AWAITING_VENDOR_CONFIRMATION",
        executedAmount,
        paymentMethod:
          typeof payload.paymentMethod === "string" && payload.paymentMethod.trim()
            ? payload.paymentMethod.trim()
            : recon.paymentMethod,
        transactionReference,
        executionProofUrl: proofUrl ?? null,
        executedByActorId: actor.id,
        executedByRole: actor.kind,
        executedAt: new Date(),
      },
    });

    await recordFinancialAudit({
      entityType: recon.entityType,
      entityId: recon.entityId,
      referenceCode: recon.referenceCode,
      vendorId: recon.vendorId,
      clientId: recon.clientId,
      eventType: "PAYMENT_EXECUTED_SENT",
      financialStatus: "AWAITING_VENDOR_CONFIRMATION",
      requestedAmount: recon.requestedAmount,
      approvedAmount: recon.approvedAmount,
      executedAmount,
      transactionReference,
      proofUrl: proofUrl ?? null,
      reason: notes || null,
      actorId: actor.id,
      actorRole: actor.kind,
      actorName: actor.name,
      previousState: { financialStatus: recon.financialStatus },
      newState: {
        financialStatus: "AWAITING_VENDOR_CONFIRMATION",
        executedAmount,
        transactionReference,
      },
      ipAddress,
      syncReconciliation: false,
      db: tx,
    });

    await logAction({
      actor: actor.id,
      actorRole: actor.kind === "support_staff" ? "staff" : "super_admin",
      action: "FINANCIAL_PAYMENT_EXECUTED",
      targetType: "PaymentReconciliation",
      targetId: recon.id,
      metadata: {
        referenceCode: recon.referenceCode,
        executedAmount,
        transactionReference,
      },
      ipAddress,
      db: tx,
    });

    return row;
  });

  if (updated.vendorId) {
    await createSupportNotification({
      recipientRole: "VENDOR",
      vendorId: updated.vendorId,
      category: "payment",
      eventType: "payment_processed",
      title: `Payment Sent for ${updated.referenceCode}`,
      message: `Transfer of INR ${executedAmount.toLocaleString("en-IN")} recorded (Ref: ${transactionReference}). Please confirm receipt.`,
      financialEntityType: updated.entityType,
      financialEntityId: updated.entityId,
      pushToMobile: true,
    });
  }

  emitRealtimeEvent({
    event: "financial_audit:updated",
    payload: {
      reconciliationId: updated.id,
      referenceCode: updated.referenceCode,
      financialStatus: updated.financialStatus,
    },
    vendorId: updated.vendorId ?? undefined,
    includeAdmins: true,
    includeSupportStaff: true,
  });

  return getFinancialRequestDetail(actor, updated.id);
};

export const confirmFinancialReceipt = async (
  actor: SupportPrincipalContext,
  idOrEntityId: string,
  payload: { confirmed?: unknown; disputeReason?: unknown; notes?: unknown },
  ipAddress: string | null = null
) => {
  await ensureBackfilledFinancialReconciliations();
  const recon = await prisma.paymentReconciliation.findFirst({
    where: {
      OR: [
        ...(isValidUuid(idOrEntityId)
          ? [{ id: idOrEntityId }, { entityId: idOrEntityId }]
          : []),
        { referenceCode: idOrEntityId },
      ],
    },
  });
  if (!recon) throw new AppError("Financial request not found.", 404);

  // Critical financial rule: Support staff cannot unilaterally confirm vendor/client receipt!
  if (actor.kind === "support_staff") {
    throw new AppError(
      "Support staff cannot confirm amount received on behalf of a vendor or customer.",
      403
    );
  }
  if (actor.kind === "vendor" && recon.vendorId !== actor.id) {
    throw new AppError("Forbidden.", 403);
  }
  if (actor.kind === "client" && recon.clientId !== actor.id) {
    throw new AppError("Forbidden.", 403);
  }

  const confirmed = payload.confirmed !== false;
  const disputeReason =
    typeof payload.disputeReason === "string" ? payload.disputeReason.trim() : "";
  if (!confirmed && !disputeReason) {
    throw new AppError("Please specify disputeReason when reporting a discrepancy.", 400);
  }

  const nextStatus: FinancialTimelineStatus = confirmed
    ? "VENDOR_CONFIRMED"
    : "CONFIRMATION_DISPUTED";

  const updated = await runTransaction(async (tx) => {
    const row = await tx.paymentReconciliation.update({
      where: { id: recon.id },
      data: {
        financialStatus: nextStatus,
        ...(confirmed
          ? { vendorConfirmedById: actor.id, vendorConfirmedAt: new Date() }
          : { vendorDisputeReason: disputeReason }),
      },
    });

    await recordFinancialAudit({
      entityType: recon.entityType,
      entityId: recon.entityId,
      referenceCode: recon.referenceCode,
      vendorId: recon.vendorId,
      clientId: recon.clientId,
      eventType: confirmed ? "RECIPIENT_CONFIRMED_RECEIPT" : "RECIPIENT_DISPUTED_RECEIPT",
      financialStatus: nextStatus,
      requestedAmount: recon.requestedAmount,
      approvedAmount: recon.approvedAmount,
      executedAmount: recon.executedAmount,
      transactionReference: recon.transactionReference,
      reason: confirmed
        ? typeof payload.notes === "string"
          ? payload.notes.trim()
          : null
        : disputeReason,
      actorId: actor.id,
      actorRole: actor.kind,
      actorName: actor.name,
      previousState: { financialStatus: recon.financialStatus },
      newState: { financialStatus: nextStatus, disputeReason: disputeReason || null },
      ipAddress,
      syncReconciliation: false,
      db: tx,
    });

    return row;
  });

  if (!confirmed) {
    await Promise.all([
      notifySuperAdminsSupportEvent({
        category: "financial",
        eventType: "confirmation_disputed",
        title: `Payment Discrepancy Reported: ${updated.referenceCode}`,
        message: `${actor.name} disputed receipt: ${disputeReason}`,
        financialEntityType: updated.entityType,
        financialEntityId: updated.entityId,
      }),
      notifyEligibleSupportStaff({
        permissionKey: "financial.escalate_disputes",
        category: "financial",
        eventType: "confirmation_disputed",
        title: `Disputed Payment: ${updated.referenceCode}`,
        message: `${actor.name} reported discrepancy: ${disputeReason}`,
        financialEntityType: updated.entityType,
        financialEntityId: updated.entityId,
      }),
    ]);
  }

  emitRealtimeEvent({
    event: "financial_audit:updated",
    payload: {
      reconciliationId: updated.id,
      referenceCode: updated.referenceCode,
      financialStatus: updated.financialStatus,
    },
    vendorId: updated.vendorId ?? undefined,
    includeAdmins: true,
    includeSupportStaff: true,
  });

  return getFinancialRequestDetail(actor, updated.id);
};

export const reconcileFinancialPayment = async (
  actor: SupportPrincipalContext,
  idOrEntityId: string,
  payload: {
    outcome?: unknown;
    notes?: unknown;
    overrideReason?: unknown;
  },
  ipAddress: string | null = null
) => {
  if (
    actor.kind !== "super_admin" &&
    actor.kind !== "admin" &&
    !actorHasPermission(actor, "financial.reconcile_payments")
  ) {
    throw new AppError(
      "Forbidden. Only SuperAdmin or authorized Senior Finance Reconciliation role can reconcile.",
      403
    );
  }

  await ensureBackfilledFinancialReconciliations();
  const recon = await prisma.paymentReconciliation.findFirst({
    where: {
      OR: [
        ...(isValidUuid(idOrEntityId)
          ? [{ id: idOrEntityId }, { entityId: idOrEntityId }]
          : []),
        { referenceCode: idOrEntityId },
      ],
    },
  });
  if (!recon) throw new AppError("Financial request not found.", 404);

  const outcome = String(payload.outcome ?? "COMPLETE")
    .trim()
    .toUpperCase();
  const notes = typeof payload.notes === "string" ? payload.notes.trim() : "";
  const overrideReason =
    typeof payload.overrideReason === "string" ? payload.overrideReason.trim() : "";

  if (
    recon.financialStatus !== "VENDOR_CONFIRMED" &&
    !overrideReason
  ) {
    throw new AppError(
      "Reconciliation requires recipient confirmation (VENDOR_CONFIRMED) or an explicit overrideReason.",
      400
    );
  }

  const nextStatus: FinancialTimelineStatus =
    outcome === "DISPUTED" || outcome === "REJECTED"
      ? "CONFIRMATION_DISPUTED"
      : "RECONCILIATION_COMPLETE";

  if (nextStatus === "CONFIRMATION_DISPUTED" && !notes && !overrideReason) {
    throw new AppError("Reason is required when rejecting/disputing reconciliation.", 400);
  }

  const updated = await runTransaction(async (tx) => {
    const row = await tx.paymentReconciliation.update({
      where: { id: recon.id },
      data: {
        financialStatus: nextStatus,
        reconciledByAdminId: actor.id,
        reconciledAt: new Date(),
        reconciliationNotes: notes || overrideReason || null,
      },
    });

    await recordFinancialAudit({
      entityType: recon.entityType,
      entityId: recon.entityId,
      referenceCode: recon.referenceCode,
      vendorId: recon.vendorId,
      clientId: recon.clientId,
      eventType:
        nextStatus === "RECONCILIATION_COMPLETE"
          ? "SUPERADMIN_RECONCILIATION_COMPLETED"
          : "SUPERADMIN_RECONCILIATION_DISPUTED",
      financialStatus: nextStatus,
      requestedAmount: recon.requestedAmount,
      approvedAmount: recon.approvedAmount,
      executedAmount: recon.executedAmount,
      transactionReference: recon.transactionReference,
      reason: overrideReason || notes || null,
      actorId: actor.id,
      actorRole: actor.kind,
      actorName: actor.name,
      previousState: { financialStatus: recon.financialStatus },
      newState: { financialStatus: nextStatus },
      ipAddress,
      syncReconciliation: false,
      db: tx,
    });

    await logAction({
      actor: actor.id,
      actorRole: actor.kind === "support_staff" ? "staff" : "super_admin",
      action:
        nextStatus === "RECONCILIATION_COMPLETE"
          ? "PAYMENT_RECONCILIATION_COMPLETE"
          : "PAYMENT_RECONCILIATION_DISPUTED",
      targetType: "PaymentReconciliation",
      targetId: recon.id,
      metadata: {
        referenceCode: recon.referenceCode,
        previousStatus: recon.financialStatus,
        nextStatus,
        notes,
        overrideReason,
      },
      ipAddress,
      db: tx,
    });

    return row;
  });

  emitRealtimeEvent({
    event: "financial_audit:updated",
    payload: {
      reconciliationId: updated.id,
      referenceCode: updated.referenceCode,
      financialStatus: updated.financialStatus,
    },
    vendorId: updated.vendorId ?? undefined,
    includeAdmins: true,
    includeSupportStaff: true,
  });

  return getFinancialRequestDetail(actor, updated.id);
};

export const getVendorSupportProfile = async (
  actor: SupportPrincipalContext,
  vendorId: string
) => {
  if (
    actor.kind === "support_staff" &&
    !actorHasPermission(actor, "vendor.view_profile")
  ) {
    throw new AppError("Forbidden. Missing 'vendor.view_profile' permission.", 403);
  }

  const vendor = await prisma.vendor.findUnique({
    where: { id: vendorId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      mobileNumber: true,
      countryName: true,
      countryIso: true,
      whatsappNumber: true,
      telegramId: true,
      verificationStatus: true,
      rejectionReason: true,
      isActive: true,
      isEmailVerified: true,
      currentTierDisplayName: true,
      effectiveCommissionRate: true,
      silverVAchievementCount: true,
      isWithdrawalEligible: true,
      createdAt: true,
      updatedAt: true,
      financialWallet: true,
      bankAccounts: {
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      },
      wallets: {
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
      },
      documents: {
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!vendor) {
    throw new AppError("Vendor account not found.", 404);
  }

  const canSeeDocs =
    actor.kind === "super_admin" ||
    actor.kind === "admin" ||
    actorHasPermission(actor, "vendor.review_documents");
  const canSeeTx =
    actor.kind === "super_admin" ||
    actor.kind === "admin" ||
    actorHasPermission(actor, "vendor.view_transactions") ||
    actorHasPermission(actor, "financial.view_requests");
  const canSeeProofs =
    actor.kind === "super_admin" ||
    actor.kind === "admin" ||
    actorHasPermission(actor, "vendor.view_proofs") ||
    actorHasPermission(actor, "financial.view_proofs");

  const [tickets, conversations, topUps, withdrawals, orders, activityLogs, auditLogs] =
    await Promise.all([
      prisma.supportTicket.findMany({
        where: {
          isDeleted: false,
          OR: [{ vendorId }, { relatedVendorId: vendorId }],
        },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: {
          id: true,
          ticketNumber: true,
          title: true,
          requesterRole: true,
          category: true,
          priority: true,
          status: true,
          isFinancialDispute: true,
          createdAt: true,
          resolvedAt: true,
        },
      }),
      prisma.supportConversation.findMany({
        where: { vendorId },
        orderBy: { updatedAt: "desc" },
        take: 20,
      }),
      canSeeTx
        ? prisma.topUpRequest.findMany({
            where: { vendorId },
            orderBy: { createdAt: "desc" },
            take: 30,
            include: { confirmations: true },
          })
        : [],
      canSeeTx
        ? prisma.vendorWithdrawal.findMany({
            where: { vendorId },
            orderBy: { createdAt: "desc" },
            take: 30,
          })
        : [],
      canSeeTx
        ? prisma.clientTransaction.findMany({
            where: { vendorId },
            orderBy: { createdAt: "desc" },
            take: 30,
            include: {
              client: { select: { id: true, firstName: true, lastName: true, email: true } },
            },
          })
        : [],
      prisma.vendorActivityLog.findMany({
        where: { vendorId },
        orderBy: { createdAt: "desc" },
        take: 80,
      }),
      canSeeTx
        ? prisma.financialAuditLog.findMany({
            where: { vendorId },
            orderBy: { createdAt: "desc" },
            take: 100,
          })
        : [],
    ]);

  // Combined chronological timeline (real DB timestamps + actors)
  const timeline: Array<{
    id: string;
    timestamp: Date;
    source: string;
    eventType: string;
    summary: string;
    actorRole: string;
    actorName: string | null;
    entityType: string;
    entityId: string;
    previousValue: unknown;
    newValue: unknown;
    proofUrl: string | null;
  }> = [];

  for (const log of activityLogs) {
    timeline.push({
      id: `act-${log.id}`,
      timestamp: log.createdAt,
      source: "ACTIVITY",
      eventType: log.eventType,
      summary: log.summary,
      actorRole: log.actorRole,
      actorName: log.actorName,
      entityType: log.entityType,
      entityId: log.entityId,
      previousValue: log.previousValue,
      newValue: log.newValue,
      proofUrl: canSeeProofs ? log.attachmentUrl : null,
    });
  }

  for (const fin of auditLogs) {
    timeline.push({
      id: `fin-${fin.id}`,
      timestamp: fin.createdAt,
      source: "FINANCIAL",
      eventType: fin.eventType,
      summary: `${fin.referenceCode} • ${fin.financialStatus.replace(/_/g, " ")}${
        fin.requestedAmount ? ` • INR ${fin.requestedAmount}` : ""
      }${fin.reason ? ` (${fin.reason})` : ""}`,
      actorRole: fin.actorRole,
      actorName: fin.actorName,
      entityType: fin.entityType,
      entityId: fin.entityId,
      previousValue: fin.previousState,
      newValue: fin.newState,
      proofUrl: canSeeProofs ? fin.proofUrl : null,
    });
  }

  // Also include historical topups / withdrawals / tickets / docs for complete zero-gap visibility
  for (const tkt of tickets) {
    timeline.push({
      id: `tkt-${tkt.id}`,
      timestamp: tkt.createdAt,
      source: "SUPPORT",
      eventType: "SUPPORT_TICKET",
      summary: `${tkt.ticketNumber}: ${tkt.title} [${tkt.status}]`,
      actorRole: tkt.requesterRole,
      actorName: null,
      entityType: "SupportTicket",
      entityId: tkt.id,
      previousValue: null,
      newValue: { status: tkt.status, priority: tkt.priority },
      proofUrl: null,
    });
  }

  timeline.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

  return {
    vendor: {
      ...vendor,
      documents: canSeeDocs ? vendor.documents : [],
    },
    tickets,
    conversations,
    topUps: topUps.map((t) => ({
      ...t,
      confirmations: t.confirmations.map((c) => ({
        ...c,
        paymentProof: canSeeProofs ? c.paymentProof : null,
      })),
    })),
    withdrawals,
    orders,
    activityLogs,
    financialAuditLogs: auditLogs.map((a) => ({
      ...a,
      proofUrl: canSeeProofs ? a.proofUrl : null,
    })),
    combinedTimeline: timeline.slice(0, 120),
  };
};

export const listCustomersForSupport = async (
  actor: SupportPrincipalContext,
  query: { page?: unknown; limit?: unknown; search?: unknown }
) => {
  if (
    actor.kind !== "super_admin" &&
    actor.kind !== "admin" &&
    !actorHasPermission(actor, "customer.view_profile")
  ) {
    throw new AppError("Forbidden. Missing 'customer.view_profile' permission.", 403);
  }

  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );
  const search = typeof query.search === "string" ? query.search.trim() : "";

  const where: Prisma.ClientAccountWhereInput = search
    ? {
        OR: [
          { firstName: { contains: search, mode: "insensitive" } },
          { lastName: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
          { mobile: { contains: search, mode: "insensitive" } },
        ],
      }
    : {};

  const [total, clients] = await Promise.all([
    prisma.clientAccount.count({ where }),
    prisma.clientAccount.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        mobile: true,
        businessType: true,
        status: true,
        isActive: true,
        isBlocked: true,
        balance: true,
        lastLoginAt: true,
        createdAt: true,
        _count: {
          select: {
            supportTickets: true,
            transactions: true,
          },
        },
      },
    }),
  ]);

  return {
    customers: clients,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getCustomerSupportDetail = async (
  actor: SupportPrincipalContext,
  clientId: string
) => {
  if (
    actor.kind !== "super_admin" &&
    actor.kind !== "admin" &&
    !actorHasPermission(actor, "customer.view_profile")
  ) {
    throw new AppError("Forbidden. Missing 'customer.view_profile' permission.", 403);
  }

  const client = await prisma.clientAccount.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      mobile: true,
      whatsappNumber: true,
      platformUrl: true,
      businessType: true,
      status: true,
      isActive: true,
      isBlocked: true,
      isVerified: true,
      balance: true,
      lastLoginAt: true,
      createdAt: true,
    },
  });
  if (!client) throw new AppError("Customer account not found.", 404);

  const canViewOrders =
    actor.kind === "super_admin" ||
    actor.kind === "admin" ||
    actorHasPermission(actor, "customer.view_orders");

  const [tickets, conversations, orders, withdrawals] = await Promise.all([
    prisma.supportTicket.findMany({
      where: { clientId, isDeleted: false },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.supportConversation.findMany({
      where: { clientId },
      orderBy: { updatedAt: "desc" },
      take: 20,
    }),
    canViewOrders
      ? prisma.clientTransaction.findMany({
          where: { clientId },
          orderBy: { createdAt: "desc" },
          take: 30,
          include: {
            vendor: {
              select: { id: true, firstName: true, lastName: true, email: true },
            },
          },
        })
      : [],
    canViewOrders
      ? prisma.clientWithdrawal.findMany({
          where: { clientId },
          orderBy: { createdAt: "desc" },
          take: 20,
        })
      : [],
  ]);

  return { customer: client, tickets, conversations, orders, withdrawals };
};

export const listVendorsForSupport = async (
  actor: SupportPrincipalContext,
  query: { page?: unknown; limit?: unknown; search?: unknown; verificationStatus?: unknown }
) => {
  if (
    actor.kind !== "super_admin" &&
    actor.kind !== "admin" &&
    !actorHasPermission(actor, "vendor.view_profile") &&
    !actorHasPermission(actor, "vendor.view_complaints")
  ) {
    throw new AppError("Forbidden. Missing 'vendor.view_profile' permission.", 403);
  }

  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );
  const search = typeof query.search === "string" ? query.search.trim() : "";
  const verStatus =
    typeof query.verificationStatus === "string" &&
    ["pending", "approved", "rejected"].includes(query.verificationStatus.toLowerCase())
      ? (query.verificationStatus.toLowerCase() as "pending" | "approved" | "rejected")
      : undefined;

  const where: Prisma.VendorWhereInput = {
    ...(verStatus ? { verificationStatus: verStatus } : {}),
    ...(search
      ? {
          OR: [
            { firstName: { contains: search, mode: "insensitive" } },
            { lastName: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
            { mobileNumber: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, vendors] = await Promise.all([
    prisma.vendor.count({ where }),
    prisma.vendor.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        mobileNumber: true,
        countryName: true,
        verificationStatus: true,
        isActive: true,
        isEmailVerified: true,
        currentTierDisplayName: true,
        effectiveCommissionRate: true,
        silverVAchievementCount: true,
        isWithdrawalEligible: true,
        createdAt: true,
        financialWallet: {
          select: {
            balance: true,
            commissionBalance: true,
            totalDeposited: true,
            totalWithdrawn: true,
          },
        },
        _count: {
          select: {
            ownedSupportTickets: true,
            topUpRequests: true,
            withdrawals: true,
          },
        },
      },
    }),
  ]);

  return {
    vendors,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};
