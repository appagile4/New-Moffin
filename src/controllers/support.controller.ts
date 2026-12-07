import type { Prisma } from "@prisma/client";
import type { Request, Response } from "express";
import { prisma } from "../config/database.js";
import { buildSessionCookieOptions } from "../config/cors.js";
import { AppError } from "../middleware/errorHandler.js";
import {
  actorHasPermission,
  parseSupportStaffFromRequest,
  SUPPORT_ACCESS_COOKIE,
  type SupportPrincipalContext,
} from "../middleware/supportAuthMiddleware.js";
import { isValidUuid } from "../middleware/vendorAdminMiddleware.js";
import * as financialAuditService from "../services/financialAudit.service.js";
import * as supportAuthService from "../services/supportAuth.service.js";
import * as supportConversationService from "../services/supportConversation.service.js";
import * as supportTicketService from "../services/supportTicket.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/controllerHelpers.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";

const requireSupportActor = (req: Request): SupportPrincipalContext => {
  if (!req.supportActor) {
    throw new AppError("Support authentication context missing.", 401);
  }
  return req.supportActor;
};

const extractMulterFiles = (req: Request): Express.Multer.File[] =>
  Array.isArray(req.files) ? (req.files as Express.Multer.File[]) : [];

const attachSupportCookie = (
  res: Response,
  token: string,
  expiresInSeconds?: number
) => {
  const maxAgeMs = Math.max(3600, Number(expiresInSeconds ?? 12 * 3600)) * 1000;
  res.cookie(SUPPORT_ACCESS_COOKIE, token, buildSessionCookieOptions(maxAgeMs));
};

// -------------------- Support Staff Auth & Profile --------------------

export const supportLogin = asyncHandler(async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await supportAuthService.loginSupportStaff({
    email: body.email,
    password: body.password,
    ipAddress: req.ip ?? null,
  });

  if (!data.requiresOtp && "token" in data && data.token) {
    attachSupportCookie(res, data.token, 12 * 3600);
  }

  sendSuccess(
    res,
    200,
    data.requiresOtp
      ? "MFA OTP sent to staff email address."
      : "Support staff authenticated successfully",
    data
  );
});

export const supportVerifyMfa = asyncHandler(async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await supportAuthService.verifySupportMfaOtp({
    challengeToken: body.challengeToken,
    otp: body.otp,
    ipAddress: req.ip ?? null,
  });
  attachSupportCookie(res, data.token, 12 * 3600);
  sendSuccess(res, 200, "MFA verification succeeded", data);
});

export const supportLogout = asyncHandler(async (req, res) => {
  let staffId: string | undefined;
  try {
    const staff = await parseSupportStaffFromRequest(req);
    staffId = staff.id;
  } catch {
    staffId = undefined;
  }
  await supportAuthService.logoutSupportStaff(staffId, req.ip ?? null);
  res.clearCookie(SUPPORT_ACCESS_COOKIE, buildSessionCookieOptions());
  sendSuccess(res, 200, "Logged out successfully", {});
});

export const supportMe = asyncHandler(async (req, res) => {
  const staff = req.supportStaff;
  if (!staff) throw new AppError("Support staff authentication required.", 401);
  const data = await supportAuthService.getSupportStaffMe(staff.id);
  sendSuccess(res, 200, "Support staff profile retrieved", data);
});

export const supportUpdatePresence = asyncHandler(async (req, res) => {
  const staff = req.supportStaff;
  if (!staff) throw new AppError("Support staff authentication required.", 401);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const updated = await supportAuthService.updateSupportPresence(
    staff.id,
    body.availabilityStatus ?? body.status
  );
  sendSuccess(res, 200, "Presence updated", updated);
});

export const supportUpdatePassword = asyncHandler(async (req, res) => {
  const staff = req.supportStaff;
  if (!staff) throw new AppError("Support staff authentication required.", 401);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await supportAuthService.updateOwnSupportPassword(staff, {
    currentPassword: body.currentPassword,
    newPassword: body.newPassword,
  });
  sendSuccess(res, 200, "Password updated successfully", data);
});

// -------------------- Notifications --------------------

export const listMySupportNotifications = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const { page, limit, skip } = parsePaginationParams(
    req.query.page,
    req.query.limit,
    30,
    100
  );

  const where: Prisma.SupportNotificationWhereInput = {};
  if (actor.kind === "support_staff") {
    where.staffId = actor.id;
  } else if (actor.kind === "vendor") {
    where.vendorId = actor.id;
  } else if (actor.kind === "client") {
    where.clientId = actor.id;
  } else {
    where.recipientRole = { in: ["SUPER_ADMIN", "ADMIN"] };
  }

  if (req.query.unreadOnly === "true") {
    where.isRead = false;
  }

  const [total, unreadCount, notifications] = await Promise.all([
    prisma.supportNotification.count({ where }),
    prisma.supportNotification.count({ where: { ...where, isRead: false } }),
    prisma.supportNotification.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
    }),
  ]);

  sendSuccess(res, 200, "Support notifications retrieved", {
    notifications,
    unreadCount,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

export const markSupportNotificationRead = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const id = String(req.params.id ?? "").trim();
  if (!isValidUuid(id)) {
    throw new AppError("Invalid notification ID.", 400);
  }
  const existing = await prisma.supportNotification.findUnique({ where: { id } });
  if (!existing) throw new AppError("Notification not found.", 404);

  const owns =
    actor.kind === "super_admin" ||
    actor.kind === "admin" ||
    (actor.kind === "support_staff" && existing.staffId === actor.id) ||
    (actor.kind === "vendor" && existing.vendorId === actor.id) ||
    (actor.kind === "client" && existing.clientId === actor.id);

  if (!owns) throw new AppError("Forbidden.", 403);

  const updated = await prisma.supportNotification.update({
    where: { id },
    data: { isRead: true, readAt: new Date() },
  });
  sendSuccess(res, 200, "Notification marked as read", { notification: updated });
});

export const markAllSupportNotificationsRead = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const where: Prisma.SupportNotificationWhereInput = { isRead: false };
  if (actor.kind === "support_staff") where.staffId = actor.id;
  else if (actor.kind === "vendor") where.vendorId = actor.id;
  else if (actor.kind === "client") where.clientId = actor.id;
  else where.recipientRole = { in: ["SUPER_ADMIN", "ADMIN"] };

  const resUpdate = await prisma.supportNotification.updateMany({
    where,
    data: { isRead: true, readAt: new Date() },
  });
  sendSuccess(res, 200, "Notifications marked as read", {
    updatedCount: resUpdate.count,
  });
});

// -------------------- Dashboard & Reference Lookups --------------------

export const getSupportDashboard = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const data = await supportTicketService.getSupportStaffDashboardSummary(actor);
  sendSuccess(res, 200, "Support dashboard summary retrieved", data);
});

export const listAssignableSupportStaff = asyncHandler(async (_req, res) => {
  const staff = await prisma.supportStaff.findMany({
    where: { isActive: true, status: "ACTIVE" },
    orderBy: [{ availabilityStatus: "asc" }, { name: "asc" }],
    select: {
      id: true,
      staffCode: true,
      name: true,
      email: true,
      availabilityStatus: true,
      maxConcurrentTickets: true,
      department: { select: { id: true, code: true, name: true } },
      role: { select: { id: true, code: true, name: true } },
    },
  });
  sendSuccess(res, 200, "Assignable support staff retrieved", { staff });
});

export const listSupportActivityLogs = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const { page, limit, skip } = parsePaginationParams(
    req.query.page,
    req.query.limit,
    30,
    100
  );
  const source = String(req.query.source ?? "all").toLowerCase();
  const vendorId =
    typeof req.query.vendorId === "string" && isValidUuid(req.query.vendorId)
      ? req.query.vendorId
      : undefined;
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";

  const canViewVendorLogs =
    actor.kind === "super_admin" ||
    actor.kind === "admin" ||
    actorHasPermission(actor, "vendor.view_activity_logs") ||
    actorHasPermission(actor, "admin.view_audit_logs");
  const canViewFinLogs =
    actor.kind === "super_admin" ||
    actor.kind === "admin" ||
    actorHasPermission(actor, "financial.view_approval_history") ||
    actorHasPermission(actor, "financial.view_transfers") ||
    actorHasPermission(actor, "admin.view_audit_logs");
  const canViewAdminAudit =
    actor.kind === "super_admin" ||
    actor.kind === "admin" ||
    actorHasPermission(actor, "admin.view_audit_logs");

  const [vendorLogs, financialLogs, ticketHistory] = await Promise.all([
    canViewVendorLogs && (source === "all" || source === "vendor")
      ? prisma.vendorActivityLog.findMany({
          where: {
            ...(vendorId ? { vendorId } : {}),
            ...(search
              ? {
                  OR: [
                    { summary: { contains: search, mode: "insensitive" } },
                    { eventType: { contains: search, mode: "insensitive" } },
                  ],
                }
              : {}),
          },
          orderBy: { createdAt: "desc" },
          take: limit,
          skip,
          include: {
            vendor: {
              select: { id: true, firstName: true, lastName: true, email: true },
            },
          },
        })
      : [],
    canViewFinLogs && (source === "all" || source === "financial")
      ? prisma.financialAuditLog.findMany({
          where: {
            ...(vendorId ? { vendorId } : {}),
            ...(search
              ? {
                  OR: [
                    { referenceCode: { contains: search, mode: "insensitive" } },
                    { eventType: { contains: search, mode: "insensitive" } },
                    { reason: { contains: search, mode: "insensitive" } },
                  ],
                }
              : {}),
          },
          orderBy: { createdAt: "desc" },
          take: limit,
          skip,
        })
      : [],
    canViewAdminAudit && (source === "all" || source === "tickets")
      ? prisma.supportTicketHistory.findMany({
          where: search
            ? {
                OR: [
                  { action: { contains: search, mode: "insensitive" } },
                  { note: { contains: search, mode: "insensitive" } },
                ],
              }
            : {},
          orderBy: { createdAt: "desc" },
          take: limit,
          skip,
          include: {
            ticket: {
              select: { id: true, ticketNumber: true, title: true },
            },
          },
        })
      : [],
  ]);

  const combined = [
    ...vendorLogs.map((l) => ({
      id: `v-${l.id}`,
      source: "VENDOR_ACTIVITY",
      timestamp: l.createdAt,
      eventType: l.eventType,
      summary: l.summary,
      actorRole: l.actorRole,
      actorName: l.actorName,
      entityType: l.entityType,
      entityId: l.entityId,
      vendorId: l.vendorId,
      vendorName: l.vendor
        ? `${l.vendor.firstName} ${l.vendor.lastName}`.trim()
        : null,
      previousValue: l.previousValue,
      newValue: l.newValue,
    })),
    ...financialLogs.map((f) => ({
      id: `f-${f.id}`,
      source: "FINANCIAL_AUDIT",
      timestamp: f.createdAt,
      eventType: f.eventType,
      summary: `${f.referenceCode} • ${f.financialStatus.replace(/_/g, " ")}${
        f.requestedAmount ? ` • INR ${f.requestedAmount}` : ""
      }${f.reason ? ` (${f.reason})` : ""}`,
      actorRole: f.actorRole,
      actorName: f.actorName,
      entityType: f.entityType,
      entityId: f.entityId,
      vendorId: f.vendorId,
      vendorName: null,
      previousValue: f.previousState,
      newValue: f.newState,
    })),
    ...ticketHistory.map((h) => ({
      id: `t-${h.id}`,
      source: "TICKET_HISTORY",
      timestamp: h.createdAt,
      eventType: h.action,
      summary: `${h.ticket?.ticketNumber ?? h.ticketId}: ${h.action}${
        h.note ? ` — ${h.note}` : ""
      }`,
      actorRole: h.actorRole,
      actorName: h.actorName,
      entityType: "SupportTicket",
      entityId: h.ticketId,
      vendorId: null,
      vendorName: null,
      previousValue: h.previousValue,
      newValue: h.newValue,
    })),
  ].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

  sendSuccess(res, 200, "Activity logs retrieved", {
    logs: combined.slice(0, limit),
    pagination: { page, limit },
  });
});

export const listRequesterFinancialReferences = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  if (actor.kind === "vendor") {
    const [topUps, withdrawals, reconciliations] = await Promise.all([
      prisma.topUpRequest.findMany({
        where: { vendorId: actor.id },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: { id: true, topUpId: true, requestedAmount: true, status: true, createdAt: true },
      }),
      prisma.vendorWithdrawal.findMany({
        where: { vendorId: actor.id },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: { id: true, withdrawalId: true, amount: true, status: true, createdAt: true },
      }),
      prisma.paymentReconciliation.findMany({
        where: { vendorId: actor.id },
        orderBy: { updatedAt: "desc" },
        take: 25,
      }),
    ]);
    sendSuccess(res, 200, "Vendor financial references retrieved", {
      topUps,
      withdrawals,
      reconciliations,
      orders: [],
      clientWithdrawals: [],
    });
    return;
  }

  if (actor.kind === "client") {
    const [orders, clientWithdrawals, reconciliations] = await Promise.all([
      prisma.clientTransaction.findMany({
        where: { clientId: actor.id },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: {
          id: true,
          transactionId: true,
          transactionNumber: true,
          vendorId: true,
          requestedAmount: true,
          status: true,
          createdAt: true,
        },
      }),
      prisma.clientWithdrawal.findMany({
        where: { clientId: actor.id },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: { id: true, withdrawalId: true, amount: true, status: true, createdAt: true },
      }),
      prisma.paymentReconciliation.findMany({
        where: { clientId: actor.id },
        orderBy: { updatedAt: "desc" },
        take: 25,
      }),
    ]);
    sendSuccess(res, 200, "Customer financial references retrieved", {
      orders,
      clientWithdrawals,
      reconciliations,
      topUps: [],
      withdrawals: [],
    });
    return;
  }

  sendSuccess(res, 200, "References", {
    topUps: [],
    withdrawals: [],
    orders: [],
    clientWithdrawals: [],
    reconciliations: [],
  });
});

// -------------------- Tickets --------------------

export const createSupportTicket = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const files = extractMulterFiles(req);
  const result = await supportTicketService.createTicket(
    actor,
    body,
    files,
    req.ip ?? null
  );
  sendSuccess(res, 201, "Support ticket created successfully", result);
});

export const listSupportTickets = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const result = await supportTicketService.listTickets(
    actor,
    req.query as Record<string, unknown>
  );
  sendSuccess(res, 200, "Tickets retrieved successfully", result);
});

export const getSupportTicketDetail = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const result = await supportTicketService.getTicketById(
    actor,
    String(req.params.id ?? "").trim()
  );
  sendSuccess(res, 200, "Ticket details retrieved", result);
});

export const updateSupportTicket = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const result = await supportTicketService.updateTicket(
    actor,
    String(req.params.id ?? "").trim(),
    (req.body ?? {}) as Record<string, unknown>,
    req.ip ?? null
  );
  sendSuccess(res, 200, "Ticket updated successfully", result);
});

export const assignSupportTicket = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await supportTicketService.assignTicket(
    actor,
    String(req.params.id ?? "").trim(),
    { staffId: body.staffId, reason: body.reason },
    req.ip ?? null
  );
  sendSuccess(res, 200, "Ticket assigned successfully", result);
});

export const escalateSupportTicket = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await supportTicketService.escalateTicket(
    actor,
    String(req.params.id ?? "").trim(),
    {
      reason: body.reason,
      toStaffId: body.toStaffId,
      newPriority: body.newPriority,
    },
    req.ip ?? null
  );
  sendSuccess(res, 200, "Ticket escalated successfully", result);
});

export const replySupportTicket = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const files = extractMulterFiles(req);
  const result = await supportTicketService.replyToTicket(
    actor,
    String(req.params.id ?? "").trim(),
    { body: body.body },
    files,
    req.ip ?? null
  );
  sendSuccess(res, 201, "Ticket reply posted", result);
});

export const addInternalNoteToTicket = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await supportTicketService.addTicketInternalNote(
    actor,
    String(req.params.id ?? "").trim(),
    body.content ?? body.note
  );
  sendSuccess(res, 201, "Internal note added", result);
});

export const resolveSupportTicket = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await supportTicketService.resolveTicket(
    actor,
    String(req.params.id ?? "").trim(),
    {
      resolutionNotes: body.resolutionNotes,
      closeImmediately: body.closeImmediately,
    },
    req.ip ?? null
  );
  sendSuccess(res, 200, "Ticket resolution recorded", result);
});

export const rateSupportTicket = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await supportTicketService.rateTicket(
    actor,
    String(req.params.id ?? "").trim(),
    { rating: body.rating, feedback: body.feedback }
  );
  sendSuccess(res, 200, "Thank you for rating your support experience", result);
});

// -------------------- Live Conversations & Messages --------------------

export const listSupportConversations = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const result = await supportConversationService.listConversations(
    actor,
    req.query as Record<string, unknown>
  );
  sendSuccess(res, 200, "Conversations retrieved", result);
});

export const startSupportConversation = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await supportConversationService.startOrOpenConversation(actor, {
    participantRole: body.participantRole,
    clientId: body.clientId,
    vendorId: body.vendorId,
    ticketId: body.ticketId,
    subject: body.subject,
  });
  sendSuccess(res, 200, "Conversation ready", result);
});

export const getSupportConversationDetail = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const result = await supportConversationService.getConversationMessagesAndContext(
    actor,
    String(req.params.conversationId ?? "").trim(),
    req.query as Record<string, unknown>
  );
  sendSuccess(res, 200, "Conversation history & context retrieved", result);
});

export const sendConversationMessage = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const files = extractMulterFiles(req);
  const result = await supportConversationService.sendMessageToConversation(
    actor,
    String(req.params.conversationId ?? "").trim(),
    {
      body: body.body,
      clientMessageId: body.clientMessageId,
      replyToMessageId: body.replyToMessageId,
      isInternal: body.isInternal === true || body.isInternal === "true",
    },
    files,
    req.ip ?? null
  );
  sendSuccess(
    res,
    result.deduplicated ? 200 : 201,
    result.deduplicated ? "Message already delivered" : "Message sent",
    result
  );
});

export const markConversationDelivered = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const ids = Array.isArray(body.messageIds)
    ? body.messageIds.map((v) => String(v))
    : undefined;
  const result = await supportConversationService.markConversationMessagesDelivered(
    actor,
    String(req.params.conversationId ?? "").trim(),
    ids
  );
  sendSuccess(res, 200, "Delivery status updated", result);
});

export const markConversationReadHandler = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const result = await supportConversationService.markConversationRead(
    actor,
    String(req.params.conversationId ?? "").trim()
  );
  sendSuccess(res, 200, "Conversation marked as read", result);
});

export const assignSupportConversation = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const result = await supportConversationService.assignConversation(
    actor,
    String(req.params.conversationId ?? "").trim(),
    { staffId: body.staffId }
  );
  sendSuccess(res, 200, "Conversation assigned", result);
});

export const closeSupportConversation = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const result = await supportConversationService.setConversationClosedState(
    actor,
    String(req.params.conversationId ?? "").trim(),
    true
  );
  sendSuccess(res, 200, "Conversation closed", result);
});

export const reopenSupportConversation = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const result = await supportConversationService.setConversationClosedState(
    actor,
    String(req.params.conversationId ?? "").trim(),
    false
  );
  sendSuccess(res, 200, "Conversation reopened", result);
});

// -------------------- Protected Attachments --------------------

export const accessSupportAttachment = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const mode = req.query.mode === "download" ? "download" : "preview";
  const result = await supportConversationService.accessProtectedAttachment(
    actor,
    String(req.params.attachmentId ?? "").trim(),
    mode,
    {
      ipAddress: req.ip ?? null,
      userAgent: req.get("user-agent") ?? null,
    }
  );
  if (req.query.redirect === "1") {
    res.redirect(result.signedUrl);
    return;
  }
  sendSuccess(res, 200, "Protected attachment signed URL generated", result);
});

// -------------------- Customer & Vendor Support Profiles --------------------

export const listSupportCustomers = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const data = await financialAuditService.listCustomersForSupport(actor, {
    page: req.query.page,
    limit: req.query.limit,
    search: req.query.search,
  });
  sendSuccess(res, 200, "Customers retrieved", data);
});

export const getSupportCustomerDetail = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const data = await financialAuditService.getCustomerSupportDetail(
    actor,
    String(req.params.clientId ?? "").trim()
  );
  sendSuccess(res, 200, "Customer support profile retrieved", data);
});

export const listSupportVendors = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const data = await financialAuditService.listVendorsForSupport(actor, {
    page: req.query.page,
    limit: req.query.limit,
    search: req.query.search,
    verificationStatus: req.query.verificationStatus,
  });
  sendSuccess(res, 200, "Vendors retrieved", data);
});

export const getSupportVendorDetail = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const data = await financialAuditService.getVendorSupportProfile(
    actor,
    String(req.params.vendorId ?? "").trim()
  );
  sendSuccess(res, 200, "Vendor support profile retrieved", data);
});

export const getVendorFinancialHistory = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const profile = await financialAuditService.getVendorSupportProfile(
    actor,
    String(req.params.vendorId ?? "").trim()
  );
  sendSuccess(res, 200, "Vendor financial history retrieved", {
    vendor: profile.vendor,
    topUps: profile.topUps,
    withdrawals: profile.withdrawals,
    orders: profile.orders,
    financialAuditLogs: profile.financialAuditLogs,
  });
});

export const getVendorActivityTimeline = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const profile = await financialAuditService.getVendorSupportProfile(
    actor,
    String(req.params.vendorId ?? "").trim()
  );
  sendSuccess(res, 200, "Vendor activity & financial timeline retrieved", {
    vendor: profile.vendor,
    activityLogs: profile.activityLogs,
    combinedTimeline: profile.combinedTimeline,
  });
});

// -------------------- Financial Verification, Execution & Reconciliation --------------------

export const listFinancialRequestsHandler = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const data = await financialAuditService.listFinancialRequests(actor, {
    page: req.query.page,
    limit: req.query.limit,
    entityType: req.query.entityType,
    financialStatus: req.query.financialStatus,
    vendorId: req.query.vendorId,
    clientId: req.query.clientId,
    search: req.query.search,
  });
  sendSuccess(res, 200, "Financial requests retrieved", data);
});

export const getFinancialRequestDetailHandler = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const data = await financialAuditService.getFinancialRequestDetail(
    actor,
    String(req.params.id ?? "").trim()
  );
  sendSuccess(res, 200, "Financial request detail retrieved", data);
});

export const reviewFinancialRequestHandler = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await financialAuditService.reviewFinancialRequest(
    actor,
    String(req.params.id ?? "").trim(),
    {
      decision: body.decision,
      approvedAmount: body.approvedAmount,
      notes: body.notes,
      rejectionReason: body.rejectionReason,
    },
    req.ip ?? null
  );
  sendSuccess(res, 200, "Financial request review recorded", data);
});

export const executeFinancialPaymentHandler = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await financialAuditService.executeFinancialPayment(
    actor,
    String(req.params.id ?? "").trim(),
    {
      transactionReference: body.transactionReference,
      executedAmount: body.executedAmount,
      paymentMethod: body.paymentMethod,
      proofUrl: body.proofUrl,
      notes: body.notes,
    },
    req.ip ?? null
  );
  sendSuccess(res, 200, "Financial payment execution recorded", data);
});

export const confirmFinancialReceiptHandler = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await financialAuditService.confirmFinancialReceipt(
    actor,
    String(req.params.id ?? "").trim(),
    {
      confirmed: body.confirmed,
      disputeReason: body.disputeReason,
      notes: body.notes,
    },
    req.ip ?? null
  );
  sendSuccess(res, 200, "Recipient confirmation updated", data);
});

export const reconcileFinancialPaymentHandler = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const data = await financialAuditService.reconcileFinancialPayment(
    actor,
    String(req.params.id ?? "").trim(),
    {
      outcome: body.outcome,
      notes: body.notes,
      overrideReason: body.overrideReason,
    },
    req.ip ?? null
  );
  sendSuccess(res, 200, "Financial reconciliation completed", data);
});

// -------------------- Analytics & Exports --------------------

export const getSupportAnalyticsHandler = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const data = await supportTicketService.getSupportAnalytics(
    actor,
    req.query as Record<string, unknown>
  );
  sendSuccess(res, 200, "Support analytics retrieved", data);
});

export const exportSupportAnalyticsCsvHandler = asyncHandler(async (req, res) => {
  const actor = requireSupportActor(req);
  const csv = await supportTicketService.exportSupportAnalyticsCsv(
    actor,
    req.query as Record<string, unknown>
  );
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="moffin-support-report-${new Date().toISOString().slice(0, 10)}.csv"`
  );
  res.status(200).send(csv);
});
