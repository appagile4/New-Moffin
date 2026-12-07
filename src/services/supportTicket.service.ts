import crypto from "node:crypto";
import type {
  Prisma,
  SupportRequesterRole,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from "@prisma/client";
import { prisma } from "../config/database.js";
import {
  CUSTOMER_TICKET_CATEGORIES,
  FINANCIAL_DISPUTE_CATEGORIES,
  VENDOR_TICKET_CATEGORIES,
} from "../constants/supportRbac.js";
import { AppError } from "../middleware/errorHandler.js";
import {
  actorHasPermission,
  type SupportPrincipalContext,
} from "../middleware/supportAuthMiddleware.js";
import { sanitizeUploadFilename } from "../middleware/uploadMiddleware.js";
import { isValidUuid } from "../middleware/vendorAdminMiddleware.js";
import { emitRealtimeEvent, emitToConversationRoom } from "../realtime/socketServer.js";
import { uploadPrivateSupportAsset } from "../utils/cloudinaryUpload.js";
import { runTransaction } from "../utils/dbTransaction.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";
import { logAction } from "./audit.service.js";
import { recordVendorActivity } from "./financialAudit.service.js";
import {
  createSupportNotification,
  notifyEligibleSupportStaff,
  notifySuperAdminsSupportEvent,
} from "./supportNotification.service.js";
import { seedSupportDefaults } from "./supportSeed.service.js";

const ALL_CATEGORIES = new Set<string>([
  ...CUSTOMER_TICKET_CATEGORIES,
  ...VENDOR_TICKET_CATEGORIES,
]);

const VALID_PRIORITIES = new Set<SupportTicketPriority>([
  "LOW",
  "NORMAL",
  "HIGH",
  "URGENT",
  "CRITICAL",
]);

const VALID_STATUSES = new Set<SupportTicketStatus>([
  "NEW",
  "OPEN",
  "ASSIGNED",
  "IN_PROGRESS",
  "WAITING_FOR_CUSTOMER",
  "WAITING_FOR_VENDOR",
  "WAITING_FOR_FINANCE",
  "ESCALATED",
  "RESOLVED",
  "CLOSED",
  "REOPENED",
]);

const generateTicketNumber = (): string => {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomInt(100000, 999999);
  const rand = crypto.randomBytes(1).toString("hex").toUpperCase();
  return `TKT-${year}-${suffix}${rand}`;
};

const generateConversationCode = (): string => {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `CONV-${ts}-${rand}`;
};

const inferDefaultPriority = (
  category: SupportTicketCategory,
  explicit?: string
): SupportTicketPriority => {
  const normalized = String(explicit ?? "")
    .trim()
    .toUpperCase() as SupportTicketPriority;
  if (VALID_PRIORITIES.has(normalized)) return normalized;
  if (category === "PAYMENT_NOT_RECEIVED" || category === "TRANSACTION_DISPUTE") {
    return "HIGH";
  }
  if (FINANCIAL_DISPUTE_CATEGORIES.has(category)) {
    return "HIGH";
  }
  return "NORMAL";
};

const assertTicketReadAccess = (
  actor: SupportPrincipalContext,
  ticket: {
    id: string;
    requesterRole: SupportRequesterRole;
    clientId: string | null;
    vendorId: string | null;
    assignedStaffId: string | null;
    isFinancialDispute: boolean;
  }
) => {
  if (actor.kind === "super_admin" || actor.kind === "admin") return;
  if (actor.kind === "client") {
    if (ticket.clientId !== actor.id) {
      throw new AppError("Forbidden. You do not own this ticket.", 403);
    }
    return;
  }
  if (actor.kind === "vendor") {
    if (ticket.vendorId !== actor.id) {
      throw new AppError("Forbidden. You do not own this ticket.", 403);
    }
    return;
  }
  if (actor.kind === "support_staff") {
    const assignedToMe = ticket.assignedStaffId === actor.id;
    if (assignedToMe) return;
    if (!actorHasPermission(actor, "tickets.view_all")) {
      throw new AppError(
        "Forbidden. Staff without 'tickets.view_all' can only view assigned tickets.",
        403
      );
    }
    if (
      ticket.requesterRole === "CUSTOMER" &&
      !actorHasPermission(actor, "customer.view_complaints")
    ) {
      throw new AppError("Forbidden. Missing customer complaint permission.", 403);
    }
    if (
      ticket.requesterRole === "VENDOR" &&
      !actorHasPermission(actor, "vendor.view_complaints")
    ) {
      throw new AppError("Forbidden. Missing vendor complaint permission.", 403);
    }
    return;
  }
  throw new AppError("Forbidden.", 403);
};

const findAutoAssignStaff = async (
  category: SupportTicketCategory,
  requesterRole: SupportRequesterRole
): Promise<{ id: string; departmentId: string | null } | null> => {
  const settings = await prisma.supportSettings.findUnique({
    where: { id: "default" },
    select: { autoAssignEnabled: true },
  });
  if (!settings?.autoAssignEnabled) return null;

  const candidates = await prisma.supportStaff.findMany({
    where: { isActive: true, status: "ACTIVE" },
    include: {
      role: {
        select: {
          isActive: true,
          permissions: { include: { permission: { select: { key: true } } } },
        },
      },
      permissions: { include: { permission: { select: { key: true } } } },
      _count: {
        select: {
          assignedTickets: {
            where: {
              isDeleted: false,
              status: { notIn: ["RESOLVED", "CLOSED"] },
            },
          },
        },
      },
    },
  });

  const requiredPerm = FINANCIAL_DISPUTE_CATEGORIES.has(category)
    ? "financial.view_requests"
    : requesterRole === "VENDOR"
      ? "vendor.view_complaints"
      : "customer.view_complaints";

  const scored = candidates
    .filter((s) => {
      const activeCount = s._count.assignedTickets;
      if (activeCount >= s.maxConcurrentTickets) return false;
      const perms = new Set<string>();
      if (s.role?.isActive) {
        for (const rp of s.role.permissions) {
          if (rp.permission?.key) perms.add(rp.permission.key);
        }
      }
      for (const sp of s.permissions) {
        if (!sp.permission?.key) continue;
        if (sp.granted) perms.add(sp.permission.key);
        else perms.delete(sp.permission.key);
      }
      return perms.has(requiredPerm) || perms.has("tickets.manage_assigned");
    })
    .map((s) => {
      const cats = Array.isArray(s.assignedCategories)
        ? s.assignedCategories.map(String)
        : [];
      const catBonus = cats.includes(category) ? -5 : 0;
      const onlineBonus = s.availabilityStatus === "ONLINE" ? -3 : 0;
      const load = s._count.assignedTickets;
      return {
        id: s.id,
        departmentId: s.departmentId,
        score: load + catBonus + onlineBonus,
      };
    })
    .sort((a, b) => a.score - b.score);

  if (scored.length === 0) return null;
  return { id: scored[0].id, departmentId: scored[0].departmentId };
};

export const createTicket = async (
  actor: SupportPrincipalContext,
  payload: Record<string, unknown>,
  files: Express.Multer.File[] = [],
  ipAddress: string | null = null
) => {
  await seedSupportDefaults();

  const title = typeof payload.title === "string" ? payload.title.trim() : "";
  const description =
    typeof payload.description === "string" ? payload.description.trim() : "";
  const rawCategory = String(payload.category ?? "OTHER")
    .trim()
    .toUpperCase() as SupportTicketCategory;
  if (!ALL_CATEGORIES.has(rawCategory)) {
    throw new AppError(`Invalid complaint category: ${rawCategory}`, 400);
  }
  if (!title || title.length < 3 || !description || description.length < 5) {
    throw new AppError(
      "Complaint title (min 3 chars) and description (min 5 chars) are required.",
      400
    );
  }

  let requesterRole: SupportRequesterRole;
  let clientId: string | null = null;
  let vendorId: string | null = null;

  if (actor.kind === "client") {
    requesterRole = "CUSTOMER";
    clientId = actor.id;
  } else if (actor.kind === "vendor") {
    requesterRole = "VENDOR";
    vendorId = actor.id;
  } else if (
    actor.kind === "super_admin" ||
    actor.kind === "admin" ||
    actor.kind === "support_staff"
  ) {
    const reqRoleRaw = String(payload.requesterRole ?? "")
      .trim()
      .toUpperCase();
    if (reqRoleRaw === "VENDOR" && typeof payload.vendorId === "string" && isValidUuid(payload.vendorId)) {
      requesterRole = "VENDOR";
      vendorId = payload.vendorId;
    } else if (
      reqRoleRaw === "CUSTOMER" &&
      typeof payload.clientId === "string" &&
      isValidUuid(payload.clientId)
    ) {
      requesterRole = "CUSTOMER";
      clientId = payload.clientId;
    } else {
      throw new AppError(
        "When staff/admin creates a ticket, valid requesterRole (CUSTOMER|VENDOR) and clientId/vendorId are required.",
        400
      );
    }
  } else {
    throw new AppError("Unsupported actor for ticket creation.", 403);
  }

  const priority = inferDefaultPriority(rawCategory, String(payload.priority ?? ""));
  const isFinancialDispute =
    Boolean(payload.isFinancialDispute) ||
    FINANCIAL_DISPUTE_CATEGORIES.has(rawCategory) ||
    Boolean(payload.relatedTopUpId || payload.relatedWithdrawalId || payload.relatedClientWithdrawalId);

  const preferredContactMethod =
    typeof payload.preferredContactMethod === "string" && payload.preferredContactMethod.trim()
      ? payload.preferredContactMethod.trim().slice(0, 40)
      : "in_app_chat";

  const relatedOrderId =
    typeof payload.relatedOrderId === "string" && isValidUuid(payload.relatedOrderId)
      ? payload.relatedOrderId
      : null;
  const relatedVendorId =
    typeof payload.relatedVendorId === "string" && isValidUuid(payload.relatedVendorId)
      ? payload.relatedVendorId
      : null;
  const relatedTopUpId =
    typeof payload.relatedTopUpId === "string" && isValidUuid(payload.relatedTopUpId)
      ? payload.relatedTopUpId
      : null;
  const relatedWithdrawalId =
    typeof payload.relatedWithdrawalId === "string" && isValidUuid(payload.relatedWithdrawalId)
      ? payload.relatedWithdrawalId
      : null;
  const relatedClientWithdrawalId =
    typeof payload.relatedClientWithdrawalId === "string" &&
    isValidUuid(payload.relatedClientWithdrawalId)
      ? payload.relatedClientWithdrawalId
      : null;
  const relatedPaymentConfirmationId =
    typeof payload.relatedPaymentConfirmationId === "string" &&
    isValidUuid(payload.relatedPaymentConfirmationId)
      ? payload.relatedPaymentConfirmationId
      : null;
  const relatedTransactionRef =
    typeof payload.relatedTransactionRef === "string" && payload.relatedTransactionRef.trim()
      ? payload.relatedTransactionRef.trim().slice(0, 120)
      : null;

  // Upload any attached screenshots/documents privately in Cloudinary
  const uploadedAttachments: Array<{
    originalFilename: string;
    sanitizedFilename: string;
    mimeType: string;
    extension: string;
    fileSizeBytes: number;
    cloudinaryPublicId: string;
    cloudinaryResourceType: "image" | "video" | "raw";
    secureUrl: string;
  }> = [];

  for (const file of files) {
    const safeName = sanitizeUploadFilename(file.originalname || "evidence");
    const ext = safeName.includes(".")
      ? safeName.split(".").pop()?.toLowerCase() || "bin"
      : "bin";
    const uploaded = await uploadPrivateSupportAsset(
      file.buffer,
      "moffin_support/private_evidence",
      file.mimetype,
      ext
    );
    uploadedAttachments.push({
      originalFilename: (file.originalname || "attachment").slice(0, 160),
      sanitizedFilename: safeName,
      mimeType: file.mimetype || "application/octet-stream",
      extension: ext,
      fileSizeBytes: file.size || file.buffer.length,
      cloudinaryPublicId: uploaded.public_id,
      cloudinaryResourceType: uploaded.resource_type,
      secureUrl: uploaded.secure_url,
    });
  }

  const sla = await prisma.supportSLA.findUnique({ where: { priority } });
  const now = new Date();
  const firstResponseDueAt = sla
    ? new Date(now.getTime() + sla.firstResponseMinutes * 60 * 1000)
    : null;
  const resolutionDueAt = sla
    ? new Date(now.getTime() + sla.resolutionMinutes * 60 * 1000)
    : null;

  const explicitStaffId =
    actor.kind !== "client" &&
    actor.kind !== "vendor" &&
    typeof payload.assignedStaffId === "string" &&
    isValidUuid(payload.assignedStaffId)
      ? payload.assignedStaffId
      : null;

  const autoTarget = explicitStaffId
    ? { id: explicitStaffId, departmentId: null }
    : await findAutoAssignStaff(rawCategory, requesterRole);

  const initialStatus: SupportTicketStatus = autoTarget ? "ASSIGNED" : "NEW";
  const ticketNumber = generateTicketNumber();

  const created = await runTransaction(async (tx) => {
    const ticket = await tx.supportTicket.create({
      data: {
        ticketNumber,
        requesterRole,
        clientId,
        vendorId,
        departmentId: autoTarget?.departmentId ?? null,
        assignedStaffId: autoTarget?.id ?? null,
        title,
        category: rawCategory,
        description,
        priority,
        status: initialStatus,
        preferredContactMethod,
        relatedOrderId,
        relatedVendorId,
        relatedTopUpId,
        relatedWithdrawalId,
        relatedClientWithdrawalId,
        relatedPaymentConfirmationId,
        relatedTransactionRef,
        isFinancialDispute,
        slaId: sla?.id ?? null,
        firstResponseDueAt,
        resolutionDueAt,
        lastActivityAt: now,
      },
    });

    if (autoTarget) {
      await tx.supportTicketAssignment.create({
        data: {
          ticketId: ticket.id,
          staffId: autoTarget.id,
          assignedByActorId: explicitStaffId ? actor.id : "system-auto-router",
          assignedByRole: explicitStaffId ? actor.kind : "system",
          reason: explicitStaffId
            ? "Assigned on creation"
            : "Automatic least-loaded category routing",
        },
      });
    }

    const conversation = await tx.supportConversation.create({
      data: {
        conversationCode: generateConversationCode(),
        ticketId: ticket.id,
        participantRole: requesterRole,
        clientId,
        vendorId,
        assignedStaffId: autoTarget?.id ?? null,
        status: autoTarget ? "ASSIGNED" : "OPEN",
        priority,
        unreadBySupport: 1,
        unreadByUser: 0,
        lastMessagePreview: title.slice(0, 140),
        lastMessageAt: now,
      },
    });

    const initialMessage = await tx.supportMessage.create({
      data: {
        conversationId: conversation.id,
        ticketId: ticket.id,
        senderType: requesterRole === "VENDOR" ? "VENDOR" : "CUSTOMER",
        senderId: clientId || vendorId || actor.id,
        senderName: actor.name,
        messageType: "TEXT",
        body: `${title}\n\n${description}`,
        deliveryStatus: "SENT",
      },
    });

    for (const att of uploadedAttachments) {
      const savedAtt = await tx.supportAttachment.create({
        data: {
          ticketId: ticket.id,
          messageId: initialMessage.id,
          conversationId: conversation.id,
          uploadedByRole: actor.kind,
          uploadedById: actor.id,
          originalFilename: att.originalFilename,
          sanitizedFilename: att.sanitizedFilename,
          mimeType: att.mimeType,
          extension: att.extension,
          fileSizeBytes: att.fileSizeBytes,
          storageProvider: "cloudinary",
          cloudinaryPublicId: att.cloudinaryPublicId,
          cloudinaryResourceType: att.cloudinaryResourceType,
          cloudinaryDeliveryType: "authenticated",
          secureUrl: att.secureUrl,
          isPrivateFinancialEvidence: isFinancialDispute,
        },
      });
      await tx.supportAttachmentAccessLog.create({
        data: {
          attachmentId: savedAtt.id,
          accessedByRole: actor.kind,
          accessedById: actor.id,
          action: "UPLOAD",
          ipAddress,
        },
      });
    }

    await tx.supportTicketHistory.create({
      data: {
        ticketId: ticket.id,
        actorId: actor.id,
        actorRole: actor.kind,
        actorName: actor.name,
        action: "TICKET_CREATED",
        newValue: {
          ticketNumber: ticket.ticketNumber,
          status: initialStatus,
          priority,
          category: rawCategory,
          assignedStaffId: autoTarget?.id ?? null,
        } as Prisma.InputJsonValue,
        note: `Complaint submitted via ${preferredContactMethod}`,
      },
    });

    if (vendorId) {
      await recordVendorActivity({
        vendorId,
        actorId: actor.id,
        actorRole: actor.kind,
        actorName: actor.name,
        eventType: "SUPPORT_TICKET_CREATED",
        summary: `Raised complaint ${ticket.ticketNumber}: ${title}`,
        entityType: "SupportTicket",
        entityId: ticket.id,
        newValue: { category: rawCategory, priority, status: initialStatus },
        ipAddress,
        db: tx,
      });
    }

    await logAction({
      actor: actor.id,
      actorRole:
        actor.kind === "vendor"
          ? "vendor"
          : actor.kind === "client"
            ? "client"
            : actor.kind === "support_staff"
              ? "staff"
              : "super_admin",
      action: "SUPPORT_TICKET_CREATED",
      targetType: "SupportTicket",
      targetId: ticket.id,
      metadata: { ticketNumber: ticket.ticketNumber, category: rawCategory, priority },
      ipAddress,
      db: tx,
    });

    return { ticketId: ticket.id, conversationId: conversation.id };
  });

  // Post-commit real-time events & notifications
  const fullTicket = await getTicketById(actor, created.ticketId);
  const evtPayload = {
    ticketId: created.ticketId,
    ticketNumber,
    conversationId: created.conversationId,
    requesterRole,
    category: rawCategory,
    priority,
    isFinancialDispute,
  };

  emitRealtimeEvent({
    event: "new_ticket",
    payload: evtPayload,
    staffId: autoTarget?.id ?? undefined,
    includeAdmins: true,
    includeSupportStaff: !autoTarget?.id,
  });

  emitRealtimeEvent({
    event: "support_ticket:updated",
    payload: { action: "created", ...evtPayload },
    vendorId: vendorId ?? undefined,
    clientId: clientId ?? undefined,
    staffId: autoTarget?.id ?? undefined,
    includeAdmins: true,
    includeSupportStaff: !autoTarget?.id,
  });

  await Promise.all([
    notifySuperAdminsSupportEvent({
      category: isFinancialDispute ? "financial" : "ticket",
      eventType: requesterRole === "VENDOR" ? "new_vendor_complaint" : "new_customer_complaint",
      title: `New ${requesterRole.toLowerCase()} complaint: ${ticketNumber}`,
      message: `${actor.name}: ${title}`,
      ticketId: created.ticketId,
      conversationId: created.conversationId,
    }),
    notifyEligibleSupportStaff({
      assignedStaffId: autoTarget?.id ?? null,
      permissionKey:
        requesterRole === "VENDOR"
          ? "vendor.view_complaints"
          : "customer.view_complaints",
      category: isFinancialDispute ? "financial" : "ticket",
      eventType: autoTarget?.id ? "ticket_assigned" : "new_ticket",
      title: autoTarget?.id
        ? `Ticket Assigned: ${ticketNumber}`
        : `New Complaint Queue: ${ticketNumber}`,
      message: `${title} (${priority})`,
      ticketId: created.ticketId,
      conversationId: created.conversationId,
    }),
  ]);

  return fullTicket;
};

export const listTickets = async (
  actor: SupportPrincipalContext,
  query: Record<string, unknown>
) => {
  await seedSupportDefaults();

  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    20,
    100
  );

  // Sync overdue flag safely in bulk
  await prisma.supportTicket.updateMany({
    where: {
      isDeleted: false,
      isOverdue: false,
      status: { notIn: ["RESOLVED", "CLOSED"] },
      resolutionDueAt: { lt: new Date() },
    },
    data: { isOverdue: true },
  });

  const where: Prisma.SupportTicketWhereInput = {
    isDeleted: false,
  };

  if (actor.kind === "client") {
    where.clientId = actor.id;
  } else if (actor.kind === "vendor") {
    where.vendorId = actor.id;
  } else if (actor.kind === "support_staff") {
    const canViewAll = actorHasPermission(actor, "tickets.view_all");
    const scope = String(query.scope ?? "all").toLowerCase();
    if (!canViewAll || scope === "assigned" || scope === "mine") {
      where.assignedStaffId = actor.id;
    } else {
      const allowedRoleFilters: SupportRequesterRole[] = [];
      if (actorHasPermission(actor, "customer.view_complaints")) {
        allowedRoleFilters.push("CUSTOMER");
      }
      if (actorHasPermission(actor, "vendor.view_complaints")) {
        allowedRoleFilters.push("VENDOR");
      }
      if (allowedRoleFilters.length === 0) {
        where.assignedStaffId = actor.id;
      } else if (allowedRoleFilters.length < 2) {
        where.OR = [
          { assignedStaffId: actor.id },
          { requesterRole: { in: allowedRoleFilters } },
        ];
      }
    }
  }

  if (typeof query.status === "string" && query.status !== "all") {
    const st = query.status.trim().toUpperCase() as SupportTicketStatus;
    if (VALID_STATUSES.has(st)) where.status = st;
  }
  if (typeof query.priority === "string" && query.priority !== "all") {
    const pr = query.priority.trim().toUpperCase() as SupportTicketPriority;
    if (VALID_PRIORITIES.has(pr)) where.priority = pr;
  }
  if (typeof query.category === "string" && query.category !== "all") {
    const cat = query.category.trim().toUpperCase() as SupportTicketCategory;
    if (ALL_CATEGORIES.has(cat)) where.category = cat;
  }
  if (typeof query.requesterRole === "string" && ["CUSTOMER", "VENDOR"].includes(query.requesterRole.toUpperCase())) {
    where.requesterRole = query.requesterRole.toUpperCase() as SupportRequesterRole;
  }
  if (query.unassignedOnly === "true" || query.scope === "unassigned") {
    where.assignedStaffId = null;
  }
  if (typeof query.assignedStaffId === "string" && isValidUuid(query.assignedStaffId)) {
    where.assignedStaffId = query.assignedStaffId;
  }
  if (query.financialDisputeOnly === "true") {
    where.isFinancialDispute = true;
  }
  if (query.overdueOnly === "true") {
    where.isOverdue = true;
    where.status = { notIn: ["RESOLVED", "CLOSED"] };
  }

  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search) {
    const searchFilter: Prisma.SupportTicketWhereInput = {
      OR: [
        { ticketNumber: { contains: search, mode: "insensitive" } },
        { title: { contains: search, mode: "insensitive" } },
        { relatedTransactionRef: { contains: search, mode: "insensitive" } },
        { client: { firstName: { contains: search, mode: "insensitive" } } },
        { client: { email: { contains: search, mode: "insensitive" } } },
        { vendor: { firstName: { contains: search, mode: "insensitive" } } },
        { vendor: { email: { contains: search, mode: "insensitive" } } },
      ],
    };
    where.AND = [...(Array.isArray(where.AND) ? where.AND : []), searchFilter];
  }

  const sortMode = String(query.sort ?? "activity").toLowerCase();
  const orderBy: Prisma.SupportTicketOrderByWithRelationInput[] =
    sortMode === "priority"
      ? [{ priority: "desc" }, { lastActivityAt: "desc" }]
      : sortMode === "sla"
        ? [{ resolutionDueAt: "asc" }, { priority: "desc" }]
        : sortMode === "newest"
          ? [{ createdAt: "desc" }]
          : [{ lastActivityAt: "desc" }];

  const [total, rows] = await Promise.all([
    prisma.supportTicket.count({ where }),
    prisma.supportTicket.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        client: { select: { id: true, firstName: true, lastName: true, email: true } },
        vendor: { select: { id: true, firstName: true, lastName: true, email: true, currentTierDisplayName: true } },
        assignedStaff: { select: { id: true, staffCode: true, name: true, email: true } },
        department: { select: { id: true, code: true, name: true } },
        conversation: {
          select: {
            id: true,
            conversationCode: true,
            status: true,
            unreadBySupport: true,
            unreadByUser: true,
            lastMessageAt: true,
          },
        },
      },
    }),
  ]);

  return {
    tickets: rows,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const getTicketById = async (
  actor: SupportPrincipalContext,
  idOrNumber: string
) => {
  const ticket = await prisma.supportTicket.findFirst({
    where: {
      isDeleted: false,
      OR: [
        ...(isValidUuid(idOrNumber) ? [{ id: idOrNumber }] : []),
        { ticketNumber: idOrNumber },
      ],
    },
    include: {
      client: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          mobile: true,
          status: true,
          balance: true,
        },
      },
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
      relatedVendor: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
      assignedStaff: {
        select: {
          id: true,
          staffCode: true,
          name: true,
          email: true,
          availabilityStatus: true,
        },
      },
      department: { select: { id: true, code: true, name: true } },
      sla: true,
      relatedOrder: {
        select: {
          id: true,
          transactionId: true,
          requestedAmount: true,
          approvedAmount: true,
          status: true,
          externalTransactionId: true,
          createdAt: true,
        },
      },
      relatedTopUp: {
        select: {
          id: true,
          topUpId: true,
          requestedAmount: true,
          status: true,
          createdAt: true,
        },
      },
      relatedWithdrawal: {
        select: {
          id: true,
          withdrawalId: true,
          amount: true,
          status: true,
          createdAt: true,
        },
      },
      relatedClientWithdrawal: {
        select: {
          id: true,
          withdrawalId: true,
          amount: true,
          status: true,
          createdAt: true,
        },
      },
      conversation: {
        include: {
          messages: {
            where:
              actor.kind === "client" || actor.kind === "vendor"
                ? { isInternal: false }
                : undefined,
            orderBy: { createdAt: "asc" },
            take: 60,
            include: {
              attachments: {
                select: {
                  id: true,
                  sanitizedFilename: true,
                  mimeType: true,
                  extension: true,
                  fileSizeBytes: true,
                  createdAt: true,
                },
              },
            },
          },
        },
      },
      attachments: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          uploadedByRole: true,
          uploadedById: true,
          originalFilename: true,
          sanitizedFilename: true,
          mimeType: true,
          extension: true,
          fileSizeBytes: true,
          isPrivateFinancialEvidence: true,
          createdAt: true,
        },
      },
      history: {
        orderBy: { createdAt: "desc" },
        take: 100,
      },
      escalations: {
        orderBy: { createdAt: "desc" },
        include: {
          fromStaff: { select: { id: true, staffCode: true, name: true } },
          toStaff: { select: { id: true, staffCode: true, name: true } },
        },
      },
      rating: true,
    },
  });

  if (!ticket) {
    throw new AppError("Support ticket not found.", 404);
  }

  assertTicketReadAccess(actor, ticket);

  const isStaffOrAdmin =
    actor.kind === "support_staff" ||
    actor.kind === "admin" ||
    actor.kind === "super_admin";

  const internalNotes = isStaffOrAdmin
    ? await prisma.supportInternalNote.findMany({
        where: { ticketId: ticket.id },
        orderBy: { createdAt: "desc" },
      })
    : [];

  return {
    ticket: {
      ...ticket,
      attachments: ticket.attachments.map((att) => ({
        ...att,
        accessPath: `/support/attachments/${att.id}/access`,
      })),
    },
    internalNotes,
  };
};

export const updateTicket = async (
  actor: SupportPrincipalContext,
  idOrNumber: string,
  payload: Record<string, unknown>,
  ipAddress: string | null = null
) => {
  if (actor.kind === "client" || actor.kind === "vendor") {
    throw new AppError("Only support staff or administrators can update ticket fields.", 403);
  }

  const existing = await prisma.supportTicket.findFirst({
    where: {
      isDeleted: false,
      OR: [
        ...(isValidUuid(idOrNumber) ? [{ id: idOrNumber }] : []),
        { ticketNumber: idOrNumber },
      ],
    },
  });
  if (!existing) throw new AppError("Ticket not found.", 404);

  assertTicketReadAccess(actor, existing);

  if (actor.kind === "support_staff") {
    if (payload.status !== undefined && !actorHasPermission(actor, "tickets.change_status")) {
      throw new AppError("Forbidden. Missing 'tickets.change_status' permission.", 403);
    }
    if (!actorHasPermission(actor, "tickets.manage_assigned") && existing.assignedStaffId !== actor.id) {
      throw new AppError("Forbidden. Missing management permission.", 403);
    }
  }

  const nextStatus =
    typeof payload.status === "string"
      ? (payload.status.trim().toUpperCase() as SupportTicketStatus)
      : existing.status;
  if (!VALID_STATUSES.has(nextStatus)) {
    throw new AppError(`Invalid status: ${nextStatus}`, 400);
  }

  const nextPriority =
    typeof payload.priority === "string"
      ? (payload.priority.trim().toUpperCase() as SupportTicketPriority)
      : existing.priority;
  if (!VALID_PRIORITIES.has(nextPriority)) {
    throw new AppError(`Invalid priority: ${nextPriority}`, 400);
  }

  if (
    (nextStatus === "CLOSED" || nextStatus === "RESOLVED") &&
    actor.kind === "support_staff" &&
    existing.requesterRole === "CUSTOMER" &&
    !actorHasPermission(actor, "customer.close_complaints") &&
    !actorHasPermission(actor, "tickets.change_status")
  ) {
    throw new AppError("Forbidden. Missing permission to close/resolve customer complaint.", 403);
  }

  const now = new Date();
  const resolutionNotes =
    typeof payload.resolutionNotes === "string"
      ? payload.resolutionNotes.trim()
      : existing.resolutionNotes;

  await runTransaction(async (tx) => {
    await tx.supportTicket.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        priority: nextPriority,
        resolutionNotes,
        lastActivityAt: now,
        ...(nextStatus === "RESOLVED" && !existing.resolvedAt ? { resolvedAt: now } : {}),
        ...(nextStatus === "CLOSED" && !existing.closedAt ? { closedAt: now } : {}),
        ...(nextStatus === "REOPENED" ? { reopenedCount: { increment: 1 } } : {}),
      },
    });

    await tx.supportConversation.updateMany({
      where: { ticketId: existing.id },
      data: {
        priority: nextPriority,
        ...(nextStatus === "CLOSED"
          ? { status: "CLOSED", closedAt: now }
          : nextStatus === "REOPENED"
            ? { status: existing.assignedStaffId ? "ASSIGNED" : "OPEN", reopenedAt: now }
            : {}),
      },
    });

    await tx.supportTicketHistory.create({
      data: {
        ticketId: existing.id,
        actorId: actor.id,
        actorRole: actor.kind,
        actorName: actor.name,
        action:
          nextStatus !== existing.status ? "STATUS_CHANGED" : "PRIORITY_UPDATED",
        previousValue: {
          status: existing.status,
          priority: existing.priority,
        } as Prisma.InputJsonValue,
        newValue: { status: nextStatus, priority: nextPriority } as Prisma.InputJsonValue,
        note: typeof payload.note === "string" ? payload.note.trim() : null,
      },
    });

    await logAction({
      actor: actor.id,
      actorRole: actor.kind === "support_staff" ? "staff" : "super_admin",
      action: "SUPPORT_TICKET_UPDATED",
      targetType: "SupportTicket",
      targetId: existing.id,
      metadata: {
        ticketNumber: existing.ticketNumber,
        fromStatus: existing.status,
        toStatus: nextStatus,
        fromPriority: existing.priority,
        toPriority: nextPriority,
      },
      ipAddress,
      db: tx,
    });
  });

  emitRealtimeEvent({
    event: "support_ticket:updated",
    payload: {
      action: "updated",
      ticketId: existing.id,
      ticketNumber: existing.ticketNumber,
      status: nextStatus,
      priority: nextPriority,
    },
    vendorId: existing.vendorId ?? undefined,
    clientId: existing.clientId ?? undefined,
    staffId: existing.assignedStaffId ?? undefined,
    includeAdmins: true,
  });

  return getTicketById(actor, existing.id);
};

export const assignTicket = async (
  actor: SupportPrincipalContext,
  idOrNumber: string,
  payload: { staffId?: unknown; reason?: unknown },
  ipAddress: string | null = null
) => {
  if (actor.kind === "client" || actor.kind === "vendor") {
    throw new AppError("Forbidden.", 403);
  }
  const existing = await prisma.supportTicket.findFirst({
    where: {
      isDeleted: false,
      OR: [
        ...(isValidUuid(idOrNumber) ? [{ id: idOrNumber }] : []),
        { ticketNumber: idOrNumber },
      ],
    },
  });
  if (!existing) throw new AppError("Ticket not found.", 404);

  if (
    actor.kind === "support_staff" &&
    !actorHasPermission(actor, "tickets.assign") &&
    !(
      existing.requesterRole === "CUSTOMER" &&
      actorHasPermission(actor, "customer.assign_tickets")
    )
  ) {
    throw new AppError("Forbidden. Missing ticket assignment permission.", 403);
  }

  const targetStaffId =
    typeof payload.staffId === "string" && isValidUuid(payload.staffId)
      ? payload.staffId
      : "";
  if (!targetStaffId) {
    throw new AppError("Valid staffId UUID is required.", 400);
  }
  const targetStaff = await prisma.supportStaff.findUnique({
    where: { id: targetStaffId },
    select: { id: true, name: true, staffCode: true, isActive: true, status: true, departmentId: true },
  });
  if (!targetStaff || !targetStaff.isActive || targetStaff.status !== "ACTIVE") {
    throw new AppError("Target support staff member is not active.", 400);
  }

  const reason = typeof payload.reason === "string" ? payload.reason.trim() : "";

  await runTransaction(async (tx) => {
    await tx.supportTicketAssignment.updateMany({
      where: { ticketId: existing.id, isActive: true },
      data: { isActive: false, unassignedAt: new Date() },
    });

    await tx.supportTicketAssignment.create({
      data: {
        ticketId: existing.id,
        staffId: targetStaff.id,
        assignedByActorId: actor.id,
        assignedByRole: actor.kind,
        reason: reason || "Manual assignment",
      },
    });

    await tx.supportTicket.update({
      where: { id: existing.id },
      data: {
        assignedStaffId: targetStaff.id,
        departmentId: targetStaff.departmentId ?? existing.departmentId,
        status: existing.status === "NEW" || existing.status === "OPEN" ? "ASSIGNED" : existing.status,
        lastActivityAt: new Date(),
      },
    });

    await tx.supportConversation.updateMany({
      where: { ticketId: existing.id },
      data: {
        assignedStaffId: targetStaff.id,
        status: "ASSIGNED",
      },
    });

    await tx.supportTicketHistory.create({
      data: {
        ticketId: existing.id,
        actorId: actor.id,
        actorRole: actor.kind,
        actorName: actor.name,
        action: existing.assignedStaffId ? "REASSIGNED" : "ASSIGNED",
        previousValue: { assignedStaffId: existing.assignedStaffId } as Prisma.InputJsonValue,
        newValue: {
          assignedStaffId: targetStaff.id,
          staffCode: targetStaff.staffCode,
          staffName: targetStaff.name,
        } as Prisma.InputJsonValue,
        note: reason || null,
      },
    });

    await logAction({
      actor: actor.id,
      actorRole: actor.kind === "support_staff" ? "staff" : "super_admin",
      action: "SUPPORT_TICKET_ASSIGNED",
      targetType: "SupportTicket",
      targetId: existing.id,
      metadata: {
        ticketNumber: existing.ticketNumber,
        fromStaffId: existing.assignedStaffId,
        toStaffId: targetStaff.id,
        reason,
      },
      ipAddress,
      db: tx,
    });
  });

  emitRealtimeEvent({
    event: "ticket_assigned",
    payload: {
      ticketId: existing.id,
      ticketNumber: existing.ticketNumber,
      assignedStaffId: targetStaff.id,
      staffName: targetStaff.name,
    },
    staffId: targetStaff.id,
    includeAdmins: true,
  });

  await createSupportNotification({
    recipientRole: "SUPPORT_STAFF",
    staffId: targetStaff.id,
    category: "ticket",
    eventType: existing.assignedStaffId ? "ticket_reassigned" : "ticket_assigned",
    title: `Ticket Assigned: ${existing.ticketNumber}`,
    message: `${actor.name} assigned "${existing.title}" to you.`,
    ticketId: existing.id,
  });

  return getTicketById(actor, existing.id);
};

export const escalateTicket = async (
  actor: SupportPrincipalContext,
  idOrNumber: string,
  payload: { reason?: unknown; toStaffId?: unknown; newPriority?: unknown },
  ipAddress: string | null = null
) => {
  if (actor.kind === "client" || actor.kind === "vendor") {
    throw new AppError("Forbidden.", 403);
  }
  if (
    actor.kind === "support_staff" &&
    !actorHasPermission(actor, "tickets.escalate") &&
    !actorHasPermission(actor, "customer.escalate_complaints") &&
    !actorHasPermission(actor, "financial.escalate_disputes")
  ) {
    throw new AppError("Forbidden. Missing escalation permission.", 403);
  }

  const reason = typeof payload.reason === "string" ? payload.reason.trim() : "";
  if (!reason) throw new AppError("Escalation reason is mandatory.", 400);

  const existing = await prisma.supportTicket.findFirst({
    where: {
      isDeleted: false,
      OR: [
        ...(isValidUuid(idOrNumber) ? [{ id: idOrNumber }] : []),
        { ticketNumber: idOrNumber },
      ],
    },
  });
  if (!existing) throw new AppError("Ticket not found.", 404);

  assertTicketReadAccess(actor, existing);

  const requestedPriority = String(payload.newPriority ?? "URGENT")
    .trim()
    .toUpperCase() as SupportTicketPriority;
  const newPriority: SupportTicketPriority = VALID_PRIORITIES.has(requestedPriority)
    ? requestedPriority
    : "URGENT";

  const toStaffId =
    typeof payload.toStaffId === "string" && isValidUuid(payload.toStaffId)
      ? payload.toStaffId
      : null;

  const nextLevel = existing.escalationLevel + 1;

  await runTransaction(async (tx) => {
    await tx.supportEscalation.create({
      data: {
        ticketId: existing.id,
        fromStaffId: existing.assignedStaffId,
        toStaffId,
        escalatedByActorId: actor.id,
        escalatedByRole: actor.kind,
        reason,
        previousPriority: existing.priority,
        newPriority,
        escalationLevel: nextLevel,
      },
    });

    await tx.supportTicket.update({
      where: { id: existing.id },
      data: {
        status: "ESCALATED",
        priority: newPriority,
        escalationLevel: nextLevel,
        ...(toStaffId ? { assignedStaffId: toStaffId } : {}),
        lastActivityAt: new Date(),
      },
    });

    await tx.supportConversation.updateMany({
      where: { ticketId: existing.id },
      data: {
        priority: newPriority,
        ...(toStaffId ? { assignedStaffId: toStaffId, status: "ASSIGNED" } : {}),
      },
    });

    await tx.supportTicketHistory.create({
      data: {
        ticketId: existing.id,
        actorId: actor.id,
        actorRole: actor.kind,
        actorName: actor.name,
        action: "ESCALATED",
        previousValue: {
          status: existing.status,
          priority: existing.priority,
          escalationLevel: existing.escalationLevel,
        } as Prisma.InputJsonValue,
        newValue: {
          status: "ESCALATED",
          priority: newPriority,
          escalationLevel: nextLevel,
          toStaffId,
        } as Prisma.InputJsonValue,
        note: reason,
      },
    });

    await logAction({
      actor: actor.id,
      actorRole: actor.kind === "support_staff" ? "staff" : "super_admin",
      action: "SUPPORT_TICKET_ESCALATED",
      targetType: "SupportTicket",
      targetId: existing.id,
      metadata: { ticketNumber: existing.ticketNumber, reason, escalationLevel: nextLevel },
      ipAddress,
      db: tx,
    });
  });

  emitRealtimeEvent({
    event: "ticket_escalated",
    payload: {
      ticketId: existing.id,
      ticketNumber: existing.ticketNumber,
      escalationLevel: nextLevel,
      priority: newPriority,
      reason,
    },
    staffId: toStaffId ?? existing.assignedStaffId ?? undefined,
    includeAdmins: true,
  });

  await notifySuperAdminsSupportEvent({
    category: "escalation",
    eventType: "ticket_escalated",
    title: `Escalated L${nextLevel}: ${existing.ticketNumber}`,
    message: `${actor.name} escalated complaint (${newPriority}): ${reason}`,
    ticketId: existing.id,
  });

  return getTicketById(actor, existing.id);
};

export const replyToTicket = async (
  actor: SupportPrincipalContext,
  idOrNumber: string,
  payload: { body?: unknown },
  files: Express.Multer.File[] = [],
  ipAddress: string | null = null
) => {
  const bodyText = typeof payload.body === "string" ? payload.body.trim() : "";
  if (!bodyText && files.length === 0) {
    throw new AppError("Reply message body or attachment is required.", 400);
  }

  const existing = await prisma.supportTicket.findFirst({
    where: {
      isDeleted: false,
      OR: [
        ...(isValidUuid(idOrNumber) ? [{ id: idOrNumber }] : []),
        { ticketNumber: idOrNumber },
      ],
    },
    include: { conversation: true },
  });
  if (!existing) throw new AppError("Ticket not found.", 404);

  assertTicketReadAccess(actor, existing);

  if (actor.kind === "support_staff") {
    const canReply =
      existing.requesterRole === "CUSTOMER"
        ? actorHasPermission(actor, "customer.reply") ||
          actorHasPermission(actor, "customer.live_chat")
        : actorHasPermission(actor, "vendor.communicate");
    if (!canReply) {
      throw new AppError("Forbidden. Missing reply permission for this requester.", 403);
    }
  }

  const uploadedAttachments: Array<{
    originalFilename: string;
    sanitizedFilename: string;
    mimeType: string;
    extension: string;
    fileSizeBytes: number;
    cloudinaryPublicId: string;
    cloudinaryResourceType: "image" | "video" | "raw";
    secureUrl: string;
  }> = [];

  for (const file of files) {
    const safeName = sanitizeUploadFilename(file.originalname || "attachment");
    const ext = safeName.includes(".")
      ? safeName.split(".").pop()?.toLowerCase() || "bin"
      : "bin";
    const uploaded = await uploadPrivateSupportAsset(
      file.buffer,
      "moffin_support/private_evidence",
      file.mimetype,
      ext
    );
    uploadedAttachments.push({
      originalFilename: (file.originalname || "attachment").slice(0, 160),
      sanitizedFilename: safeName,
      mimeType: file.mimetype || "application/octet-stream",
      extension: ext,
      fileSizeBytes: file.size || file.buffer.length,
      cloudinaryPublicId: uploaded.public_id,
      cloudinaryResourceType: uploaded.resource_type,
      secureUrl: uploaded.secure_url,
    });
  }

  const isSupportSide =
    actor.kind === "support_staff" ||
    actor.kind === "admin" ||
    actor.kind === "super_admin";
  const nextStatus: SupportTicketStatus = isSupportSide
    ? existing.requesterRole === "VENDOR"
      ? "WAITING_FOR_VENDOR"
      : "WAITING_FOR_CUSTOMER"
    : existing.status === "RESOLVED" || existing.status === "CLOSED"
      ? "REOPENED"
      : "IN_PROGRESS";

  const now = new Date();
  const senderType =
    actor.kind === "vendor"
      ? "VENDOR"
      : actor.kind === "client"
        ? "CUSTOMER"
        : actor.kind === "support_staff"
          ? "SUPPORT_STAFF"
          : "SUPER_ADMIN";

  const { conversationId, savedMessage } = await runTransaction(async (tx) => {
    let conversation = existing.conversation;
    if (!conversation) {
      conversation = await tx.supportConversation.create({
        data: {
          conversationCode: generateConversationCode(),
          ticketId: existing.id,
          participantRole: existing.requesterRole,
          clientId: existing.clientId,
          vendorId: existing.vendorId,
          assignedStaffId: existing.assignedStaffId,
          status: existing.assignedStaffId ? "ASSIGNED" : "OPEN",
          priority: existing.priority,
        },
      });
    }

    const msg = await tx.supportMessage.create({
      data: {
        conversationId: conversation.id,
        ticketId: existing.id,
        senderType,
        senderId: actor.id,
        senderName: actor.name,
        staffId: actor.kind === "support_staff" ? actor.id : null,
        adminId:
          (actor.kind === "super_admin" || actor.kind === "admin") &&
          isValidUuid(actor.id)
            ? actor.id
            : null,
        messageType: uploadedAttachments.length > 0 && !bodyText ? "ATTACHMENT" : "TEXT",
        body: bodyText || `Shared ${uploadedAttachments.length} attachment(s)`,
        deliveryStatus: "SENT",
      },
    });

    for (const att of uploadedAttachments) {
      const savedAtt = await tx.supportAttachment.create({
        data: {
          ticketId: existing.id,
          messageId: msg.id,
          conversationId: conversation.id,
          uploadedByRole: actor.kind,
          uploadedById: actor.id,
          originalFilename: att.originalFilename,
          sanitizedFilename: att.sanitizedFilename,
          mimeType: att.mimeType,
          extension: att.extension,
          fileSizeBytes: att.fileSizeBytes,
          storageProvider: "cloudinary",
          cloudinaryPublicId: att.cloudinaryPublicId,
          cloudinaryResourceType: att.cloudinaryResourceType,
          cloudinaryDeliveryType: "authenticated",
          secureUrl: att.secureUrl,
          isPrivateFinancialEvidence: existing.isFinancialDispute,
        },
      });
      await tx.supportAttachmentAccessLog.create({
        data: {
          attachmentId: savedAtt.id,
          accessedByRole: actor.kind,
          accessedById: actor.id,
          action: "UPLOAD",
          ipAddress,
        },
      });
    }

    await tx.supportConversation.update({
      where: { id: conversation.id },
      data: {
        lastMessagePreview: (bodyText || "Attachment").slice(0, 140),
        lastMessageAt: now,
        ...(isSupportSide
          ? { unreadByUser: { increment: 1 }, unreadBySupport: 0 }
          : { unreadBySupport: { increment: 1 }, unreadByUser: 0, status: existing.assignedStaffId ? "ASSIGNED" : "OPEN" }),
      },
    });

    await tx.supportTicket.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        lastActivityAt: now,
        ...(isSupportSide && !existing.firstRespondedAt ? { firstRespondedAt: now } : {}),
      },
    });

    await tx.supportTicketHistory.create({
      data: {
        ticketId: existing.id,
        actorId: actor.id,
        actorRole: actor.kind,
        actorName: actor.name,
        action: isSupportSide ? "SUPPORT_REPLY" : "REQUESTER_REPLY",
        newValue: { status: nextStatus, attachmentCount: uploadedAttachments.length } as Prisma.InputJsonValue,
        note: bodyText.slice(0, 180) || null,
      },
    });

    return { conversationId: conversation.id, savedMessage: msg };
  });

  emitToConversationRoom(conversationId, "new_message", {
    conversationId,
    message: savedMessage,
  });
  emitRealtimeEvent({
    event: "support_ticket:updated",
    payload: {
      action: "replied",
      ticketId: existing.id,
      ticketNumber: existing.ticketNumber,
      status: nextStatus,
    },
    vendorId: existing.vendorId ?? undefined,
    clientId: existing.clientId ?? undefined,
    staffId: existing.assignedStaffId ?? undefined,
    includeAdmins: true,
  });

  if (isSupportSide) {
    if (existing.vendorId) {
      await createSupportNotification({
        recipientRole: "VENDOR",
        vendorId: existing.vendorId,
        category: "ticket",
        eventType: "ticket_reply",
        title: `Support Reply on ${existing.ticketNumber}`,
        message: bodyText.slice(0, 120) || "New support response received.",
        ticketId: existing.id,
        conversationId,
        pushToMobile: true,
      });
    } else if (existing.clientId) {
      await createSupportNotification({
        recipientRole: "CUSTOMER",
        clientId: existing.clientId,
        category: "ticket",
        eventType: "ticket_reply",
        title: `Support Reply on ${existing.ticketNumber}`,
        message: bodyText.slice(0, 120) || "New support response received.",
        ticketId: existing.id,
        conversationId,
        pushToMobile: true,
      });
    }
  } else {
    await notifyEligibleSupportStaff({
      assignedStaffId: existing.assignedStaffId,
      permissionKey:
        existing.requesterRole === "VENDOR"
          ? "vendor.view_complaints"
          : "customer.view_complaints",
      category: "ticket",
      eventType: "requester_replied",
      title: `New Reply on ${existing.ticketNumber}`,
      message: `${actor.name}: ${bodyText.slice(0, 120)}`,
      ticketId: existing.id,
      conversationId,
    });
  }

  return getTicketById(actor, existing.id);
};

export const addTicketInternalNote = async (
  actor: SupportPrincipalContext,
  idOrNumber: string,
  content: unknown
) => {
  if (actor.kind === "client" || actor.kind === "vendor") {
    throw new AppError("Customers and vendors cannot add internal notes.", 403);
  }
  if (
    actor.kind === "support_staff" &&
    !actorHasPermission(actor, "tickets.add_internal_notes")
  ) {
    throw new AppError("Forbidden. Missing 'tickets.add_internal_notes' permission.", 403);
  }
  const text = typeof content === "string" ? content.trim() : "";
  if (!text) throw new AppError("Internal note content is required.", 400);

  const existing = await prisma.supportTicket.findFirst({
    where: {
      isDeleted: false,
      OR: [
        ...(isValidUuid(idOrNumber) ? [{ id: idOrNumber }] : []),
        { ticketNumber: idOrNumber },
      ],
    },
    include: { conversation: { select: { id: true } } },
  });
  if (!existing) throw new AppError("Ticket not found.", 404);
  assertTicketReadAccess(actor, existing);

  const note = await runTransaction(async (tx) => {
    const created = await tx.supportInternalNote.create({
      data: {
        ticketId: existing.id,
        conversationId: existing.conversation?.id ?? null,
        authorActorId: actor.id,
        authorRole: actor.kind,
        authorName: actor.name,
        staffId: actor.kind === "support_staff" ? actor.id : null,
        adminId:
          (actor.kind === "super_admin" || actor.kind === "admin") &&
          isValidUuid(actor.id)
            ? actor.id
            : null,
        content: text,
      },
    });

    await tx.supportTicketHistory.create({
      data: {
        ticketId: existing.id,
        actorId: actor.id,
        actorRole: actor.kind,
        actorName: actor.name,
        action: "INTERNAL_NOTE_ADDED",
        note: "Staff-only internal note recorded",
      },
    });

    return created;
  });

  if (existing.conversation?.id) {
    emitToConversationRoom(
      existing.conversation.id,
      "conversation_updated",
      { ticketId: existing.id, hasNewInternalNote: true },
      { staffOnly: true }
    );
  }

  return { note };
};

export const resolveTicket = async (
  actor: SupportPrincipalContext,
  idOrNumber: string,
  payload: { resolutionNotes?: unknown; closeImmediately?: unknown },
  ipAddress: string | null = null
) => {
  const status: SupportTicketStatus = payload.closeImmediately ? "CLOSED" : "RESOLVED";
  return updateTicket(
    actor,
    idOrNumber,
    {
      status,
      resolutionNotes: payload.resolutionNotes,
      note: `Ticket marked ${status}`,
    },
    ipAddress
  );
};

export const rateTicket = async (
  actor: SupportPrincipalContext,
  idOrNumber: string,
  payload: { rating?: unknown; feedback?: unknown }
) => {
  if (actor.kind !== "client" && actor.kind !== "vendor") {
    throw new AppError("Only customers or vendors can rate resolved tickets.", 403);
  }
  const ratingNum = Number(payload.rating);
  if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    throw new AppError("Rating must be an integer between 1 and 5.", 400);
  }
  const existing = await prisma.supportTicket.findFirst({
    where: {
      isDeleted: false,
      OR: [
        ...(isValidUuid(idOrNumber) ? [{ id: idOrNumber }] : []),
        { ticketNumber: idOrNumber },
      ],
    },
  });
  if (!existing) throw new AppError("Ticket not found.", 404);
  assertTicketReadAccess(actor, existing);

  const saved = await prisma.supportRating.upsert({
    where: { ticketId: existing.id },
    create: {
      ticketId: existing.id,
      raterRole: actor.kind === "vendor" ? "VENDOR" : "CUSTOMER",
      clientId: existing.clientId,
      vendorId: existing.vendorId,
      staffId: existing.assignedStaffId,
      rating: ratingNum,
      feedback: typeof payload.feedback === "string" ? payload.feedback.trim() : null,
    },
    update: {
      rating: ratingNum,
      feedback: typeof payload.feedback === "string" ? payload.feedback.trim() : null,
    },
  });

  return { rating: saved };
};

export const getSupportStaffDashboardSummary = async (
  actor: SupportPrincipalContext
) => {
  await seedSupportDefaults();

  const staffId = actor.kind === "support_staff" ? actor.id : null;
  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);

  await prisma.supportTicket.updateMany({
    where: {
      isDeleted: false,
      isOverdue: false,
      status: { notIn: ["RESOLVED", "CLOSED"] },
      resolutionDueAt: { lt: new Date() },
    },
    data: { isOverdue: true },
  });

  const canViewAll =
    actor.kind === "super_admin" ||
    actor.kind === "admin" ||
    actorHasPermission(actor, "tickets.view_all");

  const visibleScope: Prisma.SupportTicketWhereInput = {
    isDeleted: false,
    ...(!canViewAll && staffId ? { assignedStaffId: staffId } : {}),
  };

  const [
    totalAssignedTickets,
    newComplaints,
    unassignedComplaints,
    activeLiveChats,
    highPriorityIssues,
    pendingCustomerResponses,
    pendingVendorResponses,
    financialDisputes,
    resolvedToday,
    overdueTickets,
    assignedTickets,
    topPriorityRequests,
    recentConversations,
    recentActivity,
  ] = await Promise.all([
    staffId
      ? prisma.supportTicket.count({
          where: { isDeleted: false, assignedStaffId: staffId, status: { notIn: ["CLOSED"] } },
        })
      : prisma.supportTicket.count({ where: { isDeleted: false, assignedStaffId: { not: null } } }),
    prisma.supportTicket.count({ where: { ...visibleScope, status: "NEW" } }),
    canViewAll
      ? prisma.supportTicket.count({ where: { isDeleted: false, assignedStaffId: null, status: { notIn: ["RESOLVED", "CLOSED"] } } })
      : 0,
    prisma.supportConversation.count({
      where: {
        status: { in: ["OPEN", "ASSIGNED"] },
        ...(!canViewAll && staffId ? { assignedStaffId: staffId } : {}),
      },
    }),
    prisma.supportTicket.count({
      where: {
        ...visibleScope,
        priority: { in: ["HIGH", "URGENT", "CRITICAL"] },
        status: { notIn: ["RESOLVED", "CLOSED"] },
      },
    }),
    prisma.supportTicket.count({ where: { ...visibleScope, status: "WAITING_FOR_CUSTOMER" } }),
    prisma.supportTicket.count({ where: { ...visibleScope, status: "WAITING_FOR_VENDOR" } }),
    prisma.supportTicket.count({
      where: {
        ...visibleScope,
        isFinancialDispute: true,
        status: { notIn: ["RESOLVED", "CLOSED"] },
      },
    }),
    prisma.supportTicket.count({
      where: {
        ...visibleScope,
        resolvedAt: { gte: startOfToday },
      },
    }),
    prisma.supportTicket.count({
      where: {
        ...visibleScope,
        isOverdue: true,
        status: { notIn: ["RESOLVED", "CLOSED"] },
      },
    }),
    prisma.supportTicket.findMany({
      where: staffId
        ? { isDeleted: false, assignedStaffId: staffId }
        : { isDeleted: false, status: { notIn: ["CLOSED"] } },
      orderBy: [{ lastActivityAt: "desc" }],
      take: 15,
      include: {
        client: { select: { id: true, firstName: true, lastName: true, email: true } },
        vendor: { select: { id: true, firstName: true, lastName: true, email: true } },
        assignedStaff: { select: { id: true, staffCode: true, name: true } },
      },
    }),
    prisma.supportTicket.findMany({
      where: {
        ...visibleScope,
        status: { notIn: ["RESOLVED", "CLOSED"] },
        OR: [
          { isFinancialDispute: true },
          { status: "ESCALATED" },
          { priority: { in: ["CRITICAL", "URGENT", "HIGH"] } },
          { isOverdue: true },
        ],
      },
      orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
      take: 12,
      include: {
        client: { select: { id: true, firstName: true, lastName: true } },
        vendor: { select: { id: true, firstName: true, lastName: true } },
        assignedStaff: { select: { id: true, name: true, staffCode: true } },
      },
    }),
    prisma.supportConversation.findMany({
      where: {
        status: { in: ["OPEN", "ASSIGNED"] },
        ...(!canViewAll && staffId ? { assignedStaffId: staffId } : {}),
      },
      orderBy: { lastMessageAt: "desc" },
      take: 12,
      include: {
        client: { select: { id: true, firstName: true, lastName: true, email: true } },
        vendor: { select: { id: true, firstName: true, lastName: true, email: true } },
        ticket: { select: { id: true, ticketNumber: true, priority: true, status: true } },
      },
    }),
    prisma.supportTicketHistory.findMany({
      where: !canViewAll && staffId ? { ticket: { assignedStaffId: staffId } } : undefined,
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        ticket: { select: { id: true, ticketNumber: true, title: true } },
      },
    }),
  ]);

  return {
    cards: {
      totalAssignedTickets,
      newComplaints,
      unassignedComplaints,
      activeLiveChats,
      highPriorityIssues,
      pendingCustomerResponses,
      pendingVendorResponses,
      financialDisputes,
      resolvedToday,
      overdueTickets,
    },
    assignedTickets,
    topPriorityRequests,
    recentConversations,
    recentActivity,
  };
};

export const getAdminSupportControlOverview = async () => {
  await seedSupportDefaults();

  const [
    totalComplaints,
    activeComplaints,
    unassignedTickets,
    activeSupportChats,
    criticalIssues,
    financialDisputes,
    pendingVendorPayments,
    pendingPaymentConfirmations,
    escalatedTickets,
    resolvedComplaints,
    recentEscalations,
    onlineStaff,
    recentAuditLogs,
  ] = await Promise.all([
    prisma.supportTicket.count({ where: { isDeleted: false } }),
    prisma.supportTicket.count({
      where: { isDeleted: false, status: { notIn: ["RESOLVED", "CLOSED"] } },
    }),
    prisma.supportTicket.count({
      where: {
        isDeleted: false,
        assignedStaffId: null,
        status: { notIn: ["RESOLVED", "CLOSED"] },
      },
    }),
    prisma.supportConversation.count({ where: { status: { in: ["OPEN", "ASSIGNED"] } } }),
    prisma.supportTicket.count({
      where: {
        isDeleted: false,
        priority: { in: ["CRITICAL", "URGENT"] },
        status: { notIn: ["RESOLVED", "CLOSED"] },
      },
    }),
    prisma.supportTicket.count({
      where: {
        isDeleted: false,
        isFinancialDispute: true,
        status: { notIn: ["RESOLVED", "CLOSED"] },
      },
    }),
    prisma.vendorWithdrawal.count({
      where: { status: { in: ["PENDING_ADMIN_PAYMENT", "PAYMENT_SENT_BY_ADMIN"] } },
    }),
    prisma.paymentConfirmation.count({ where: { status: "PAYMENT_SUBMITTED" } }),
    prisma.supportTicket.count({ where: { isDeleted: false, status: "ESCALATED" } }),
    prisma.supportTicket.count({
      where: { isDeleted: false, status: { in: ["RESOLVED", "CLOSED"] } },
    }),
    prisma.supportEscalation.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
      include: {
        ticket: { select: { id: true, ticketNumber: true, title: true, priority: true } },
        fromStaff: { select: { id: true, name: true, staffCode: true } },
        toStaff: { select: { id: true, name: true, staffCode: true } },
      },
    }),
    prisma.supportStaff.findMany({
      where: { isActive: true, status: "ACTIVE" },
      select: {
        id: true,
        staffCode: true,
        name: true,
        availabilityStatus: true,
        lastActiveAt: true,
        department: { select: { name: true } },
        _count: {
          select: {
            assignedTickets: {
              where: { isDeleted: false, status: { notIn: ["RESOLVED", "CLOSED"] } },
            },
          },
        },
      },
      orderBy: [{ availabilityStatus: "asc" }, { name: "asc" }],
      take: 25,
    }),
    prisma.auditLog.findMany({
      orderBy: { timestamp: "desc" },
      take: 25,
    }),
  ]);

  return {
    overview: {
      totalComplaints,
      activeComplaints,
      unassignedTickets,
      activeSupportChats,
      criticalIssues,
      financialDisputes,
      pendingVendorPayments,
      pendingPaymentConfirmations,
      escalatedTickets,
      resolvedComplaints,
    },
    recentEscalations,
    onlineStaff,
    recentAuditLogs,
  };
};

export const getSupportAnalytics = async (
  actor: SupportPrincipalContext,
  query: Record<string, unknown>
) => {
  if (
    actor.kind === "support_staff" &&
    !actorHasPermission(actor, "admin.view_analytics")
  ) {
    throw new AppError("Forbidden. Missing 'admin.view_analytics' permission.", 403);
  }

  const preset = String(query.range ?? "30d").toLowerCase();
  const now = new Date();
  let fromDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  if (preset === "today") {
    fromDate = new Date(now);
    fromDate.setUTCHours(0, 0, 0, 0);
  } else if (preset === "7d") {
    fromDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  } else if (preset === "custom" && typeof query.from === "string") {
    const parsed = new Date(query.from);
    if (!Number.isNaN(parsed.getTime())) fromDate = parsed;
  }

  let toDate = now;
  if (preset === "custom" && typeof query.to === "string") {
    const parsed = new Date(query.to);
    if (!Number.isNaN(parsed.getTime())) toDate = parsed;
  }

  const ticketWhere: Prisma.SupportTicketWhereInput = {
    isDeleted: false,
    createdAt: { gte: fromDate, lte: toDate },
    ...(typeof query.staffId === "string" && isValidUuid(query.staffId)
      ? { assignedStaffId: query.staffId }
      : {}),
    ...(typeof query.departmentId === "string" && isValidUuid(query.departmentId)
      ? { departmentId: query.departmentId }
      : {}),
    ...(typeof query.category === "string" && query.category !== "all"
      ? { category: query.category.toUpperCase() as SupportTicketCategory }
      : {}),
    ...(typeof query.priority === "string" && query.priority !== "all"
      ? { priority: query.priority.toUpperCase() as SupportTicketPriority }
      : {}),
    ...(typeof query.status === "string" && query.status !== "all"
      ? { status: query.status.toUpperCase() as SupportTicketStatus }
      : {}),
  };

  const [tickets, ratings, staffList, confirmations] = await Promise.all([
    prisma.supportTicket.findMany({
      where: ticketWhere,
      select: {
        id: true,
        requesterRole: true,
        category: true,
        priority: true,
        status: true,
        assignedStaffId: true,
        isFinancialDispute: true,
        reopenedCount: true,
        escalationLevel: true,
        createdAt: true,
        firstRespondedAt: true,
        resolvedAt: true,
      },
    }),
    prisma.supportRating.findMany({
      where: { createdAt: { gte: fromDate, lte: toDate } },
      select: { raterRole: true, rating: true, staffId: true },
    }),
    prisma.supportStaff.findMany({
      select: {
        id: true,
        staffCode: true,
        name: true,
        department: { select: { name: true } },
      },
    }),
    prisma.paymentConfirmation.findMany({
      where: {
        createdAt: { gte: fromDate, lte: toDate },
        verifiedAt: { not: null },
      },
      select: { createdAt: true, verifiedAt: true },
      take: 300,
    }),
  ]);

  let firstRespMinutesSum = 0;
  let firstRespCount = 0;
  let resolutionMinutesSum = 0;
  let resolutionCount = 0;
  let finResolutionSum = 0;
  let finResolutionCount = 0;
  let unresolved = 0;
  let reopened = 0;
  let escalated = 0;

  const byCategory: Record<string, number> = {};
  const byRequester: Record<string, number> = { CUSTOMER: 0, VENDOR: 0 };
  const staffMap = new Map<
    string,
    { assigned: number; resolved: number; open: number; respSum: number; respCnt: number }
  >();

  for (const t of tickets) {
    byCategory[t.category] = (byCategory[t.category] ?? 0) + 1;
    byRequester[t.requesterRole] = (byRequester[t.requesterRole] ?? 0) + 1;
    if (t.status !== "RESOLVED" && t.status !== "CLOSED") unresolved += 1;
    if (t.reopenedCount > 0) reopened += 1;
    if (t.escalationLevel > 0 || t.status === "ESCALATED") escalated += 1;

    if (t.firstRespondedAt) {
      const mins = Math.max(
        0,
        (t.firstRespondedAt.getTime() - t.createdAt.getTime()) / 60000
      );
      firstRespMinutesSum += mins;
      firstRespCount += 1;
      if (t.assignedStaffId) {
        const entry = staffMap.get(t.assignedStaffId) ?? {
          assigned: 0,
          resolved: 0,
          open: 0,
          respSum: 0,
          respCnt: 0,
        };
        entry.respSum += mins;
        entry.respCnt += 1;
        staffMap.set(t.assignedStaffId, entry);
      }
    }

    if (t.resolvedAt) {
      const mins = Math.max(
        0,
        (t.resolvedAt.getTime() - t.createdAt.getTime()) / 60000
      );
      resolutionMinutesSum += mins;
      resolutionCount += 1;
      if (t.isFinancialDispute) {
        finResolutionSum += mins;
        finResolutionCount += 1;
      }
    }

    if (t.assignedStaffId) {
      const entry = staffMap.get(t.assignedStaffId) ?? {
        assigned: 0,
        resolved: 0,
        open: 0,
        respSum: 0,
        respCnt: 0,
      };
      entry.assigned += 1;
      if (t.status === "RESOLVED" || t.status === "CLOSED") entry.resolved += 1;
      else entry.open += 1;
      staffMap.set(t.assignedStaffId, entry);
    }
  }

  let custRatingSum = 0;
  let custRatingCnt = 0;
  let vendRatingSum = 0;
  let vendRatingCnt = 0;
  for (const r of ratings) {
    if (r.raterRole === "CUSTOMER") {
      custRatingSum += r.rating;
      custRatingCnt += 1;
    } else {
      vendRatingSum += r.rating;
      vendRatingCnt += 1;
    }
  }

  let confDelayMinutesSum = 0;
  for (const c of confirmations) {
    if (c.verifiedAt) {
      confDelayMinutesSum += Math.max(
        0,
        (c.verifiedAt.getTime() - c.createdAt.getTime()) / 60000
      );
    }
  }

  const total = tickets.length;
  return {
    range: { from: fromDate.toISOString(), to: toDate.toISOString(), preset },
    summary: {
      totalComplaints: total,
      unresolvedComplaints: unresolved,
      reopenedComplaints: reopened,
      escalationRatePercent:
        total > 0 ? Number(((escalated / total) * 100).toFixed(1)) : 0,
      avgFirstResponseMinutes:
        firstRespCount > 0 ? Math.round(firstRespMinutesSum / firstRespCount) : 0,
      avgResolutionMinutes:
        resolutionCount > 0 ? Math.round(resolutionMinutesSum / resolutionCount) : 0,
      financialDisputeResolutionMinutes:
        finResolutionCount > 0
          ? Math.round(finResolutionSum / finResolutionCount)
          : 0,
      paymentConfirmationDelayMinutes:
        confirmations.length > 0
          ? Math.round(confDelayMinutesSum / confirmations.length)
          : 0,
      customerSatisfaction:
        custRatingCnt > 0 ? Number((custRatingSum / custRatingCnt).toFixed(2)) : 0,
      vendorSatisfaction:
        vendRatingCnt > 0 ? Number((vendRatingSum / vendRatingCnt).toFixed(2)) : 0,
    },
    complaintsByCategory: Object.entries(byCategory).map(([category, count]) => ({
      category,
      count,
    })),
    complaintsByRequester: byRequester,
    staffPerformance: staffList.map((s) => {
      const m = staffMap.get(s.id) ?? {
        assigned: 0,
        resolved: 0,
        open: 0,
        respSum: 0,
        respCnt: 0,
      };
      return {
        staffId: s.id,
        staffCode: s.staffCode,
        name: s.name,
        department: s.department?.name ?? "Unassigned",
        assigned: m.assigned,
        resolved: m.resolved,
        openWorkload: m.open,
        avgFirstResponseMinutes:
          m.respCnt > 0 ? Math.round(m.respSum / m.respCnt) : 0,
      };
    }),
  };
};

export const exportSupportAnalyticsCsv = async (
  actor: SupportPrincipalContext,
  query: Record<string, unknown>
): Promise<string> => {
  if (
    actor.kind === "support_staff" &&
    !actorHasPermission(actor, "admin.export_reports")
  ) {
    throw new AppError("Forbidden. Missing 'admin.export_reports' permission.", 403);
  }
  const analytics = await getSupportAnalytics(actor, query);
  const rows = await prisma.supportTicket.findMany({
    where: {
      isDeleted: false,
      createdAt: {
        gte: new Date(analytics.range.from),
        lte: new Date(analytics.range.to),
      },
    },
    orderBy: { createdAt: "desc" },
    take: 2000,
    include: {
      assignedStaff: { select: { staffCode: true, name: true } },
      department: { select: { name: true } },
    },
  });

  const escapeCsv = (v: unknown): string => {
    const s = String(v ?? "").replace(/"/g, '""');
    return `"${s}"`;
  };

  const headers = [
    "Ticket Number",
    "Requester Role",
    "Category",
    "Priority",
    "Status",
    "Financial Dispute",
    "Overdue",
    "Escalation Level",
    "Assigned Staff Code",
    "Assigned Staff Name",
    "Department",
    "Created At UTC",
    "First Responded At UTC",
    "Resolved At UTC",
  ];

  const lines = [
    headers.map(escapeCsv).join(","),
    ...rows.map((r) =>
      [
        r.ticketNumber,
        r.requesterRole,
        r.category,
        r.priority,
        r.status,
        r.isFinancialDispute ? "YES" : "NO",
        r.isOverdue ? "YES" : "NO",
        r.escalationLevel,
        r.assignedStaff?.staffCode ?? "",
        r.assignedStaff?.name ?? "Unassigned",
        r.department?.name ?? "",
        r.createdAt.toISOString(),
        r.firstRespondedAt?.toISOString() ?? "",
        r.resolvedAt?.toISOString() ?? "",
      ]
        .map(escapeCsv)
        .join(",")
    ),
  ];

  return lines.join("\n");
};
