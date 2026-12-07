import crypto from "node:crypto";
import type { Prisma, SupportRequesterRole } from "@prisma/client";
import { prisma } from "../config/database.js";
import { AppError } from "../middleware/errorHandler.js";
import {
  actorHasPermission,
  type SupportPrincipalContext,
} from "../middleware/supportAuthMiddleware.js";
import { sanitizeUploadFilename } from "../middleware/uploadMiddleware.js";
import { isValidUuid } from "../middleware/vendorAdminMiddleware.js";
import {
  emitRealtimeEvent,
  emitToConversationRoom,
  type SocketPrincipal,
} from "../realtime/socketServer.js";
import {
  getSignedAuthenticatedCloudinaryUrl,
  uploadPrivateSupportAsset,
} from "../utils/cloudinaryUpload.js";
import { runTransaction } from "../utils/dbTransaction.js";
import { parsePaginationParams } from "../utils/vendorSanitizer.js";
import { logAction } from "./audit.service.js";
import {
  createSupportNotification,
  notifyEligibleSupportStaff,
} from "./supportNotification.service.js";

const generateConversationCode = (): string => {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `CONV-${ts}-${rand}`;
};

export const canActorAccessConversation = async (
  actor:
    | SupportPrincipalContext
    | SocketPrincipal,
  conversationId: string
): Promise<boolean> => {
  const conv = await prisma.supportConversation.findUnique({
    where: { id: conversationId },
    select: {
      id: true,
      participantRole: true,
      clientId: true,
      vendorId: true,
      assignedStaffId: true,
    },
  });
  if (!conv) return false;

  if (actor.kind === "admin" || actor.kind === "super_admin") return true;
  if (actor.kind === "client") return conv.clientId === actor.id;
  if (actor.kind === "vendor") return conv.vendorId === actor.id;
  if (actor.kind === "support_staff") {
    if (conv.assignedStaffId === actor.id) return true;
    const perms =
      actor.permissions instanceof Set
        ? actor.permissions
        : new Set(actor.permissions);
    if (!perms.has("tickets.view_all")) return false;
    if (conv.participantRole === "CUSTOMER") {
      return perms.has("customer.live_chat") || perms.has("customer.view_complaints");
    }
    if (conv.participantRole === "VENDOR") {
      return perms.has("vendor.communicate") || perms.has("vendor.view_complaints");
    }
  }
  return false;
};

export const listConversations = async (
  actor: SupportPrincipalContext,
  query: Record<string, unknown>
) => {
  const { page, limit, skip } = parsePaginationParams(
    query.page,
    query.limit,
    30,
    100
  );

  const where: Prisma.SupportConversationWhereInput = {};

  if (actor.kind === "client") {
    where.clientId = actor.id;
  } else if (actor.kind === "vendor") {
    where.vendorId = actor.id;
  } else if (actor.kind === "support_staff") {
    const canViewAll = actorHasPermission(actor, "tickets.view_all");
    const filterScope = String(query.scope ?? "all").toLowerCase();
    if (!canViewAll || filterScope === "mine") {
      where.assignedStaffId = actor.id;
    } else {
      const roles: SupportRequesterRole[] = [];
      if (actorHasPermission(actor, "customer.live_chat") || actorHasPermission(actor, "customer.view_complaints")) {
        roles.push("CUSTOMER");
      }
      if (actorHasPermission(actor, "vendor.communicate") || actorHasPermission(actor, "vendor.view_complaints")) {
        roles.push("VENDOR");
      }
      if (roles.length === 0) {
        where.assignedStaffId = actor.id;
      } else if (roles.length < 2) {
        where.OR = [
          { assignedStaffId: actor.id },
          { participantRole: { in: roles } },
        ];
      }
    }
  }

  const statusParam = String(query.status ?? "active").toLowerCase();
  if (statusParam === "active") {
    where.status = { in: ["OPEN", "ASSIGNED"] };
  } else if (statusParam === "closed") {
    where.status = "CLOSED";
  } else if (statusParam === "unassigned") {
    where.assignedStaffId = null;
  }

  if (query.unreadOnly === "true") {
    if (actor.kind === "client" || actor.kind === "vendor") {
      where.unreadByUser = { gt: 0 };
    } else {
      where.unreadBySupport = { gt: 0 };
    }
  }

  if (typeof query.participantRole === "string" && ["CUSTOMER", "VENDOR"].includes(query.participantRole.toUpperCase())) {
    where.participantRole = query.participantRole.toUpperCase() as SupportRequesterRole;
  }

  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search) {
    const searchFilter: Prisma.SupportConversationWhereInput = {
      OR: [
        { conversationCode: { contains: search, mode: "insensitive" } },
        { lastMessagePreview: { contains: search, mode: "insensitive" } },
        { ticket: { ticketNumber: { contains: search, mode: "insensitive" } } },
        { ticket: { title: { contains: search, mode: "insensitive" } } },
        { client: { firstName: { contains: search, mode: "insensitive" } } },
        { client: { email: { contains: search, mode: "insensitive" } } },
        { vendor: { firstName: { contains: search, mode: "insensitive" } } },
        { vendor: { email: { contains: search, mode: "insensitive" } } },
      ],
    };
    where.AND = [...(Array.isArray(where.AND) ? where.AND : []), searchFilter];
  }

  const [total, conversations] = await Promise.all([
    prisma.supportConversation.count({ where }),
    prisma.supportConversation.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ lastMessageAt: "desc" }, { updatedAt: "desc" }],
      include: {
        client: { select: { id: true, firstName: true, lastName: true, email: true, mobile: true } },
        vendor: { select: { id: true, firstName: true, lastName: true, email: true, mobileNumber: true, currentTierDisplayName: true } },
        assignedStaff: {
          select: { id: true, staffCode: true, name: true, availabilityStatus: true },
        },
        ticket: {
          select: {
            id: true,
            ticketNumber: true,
            title: true,
            category: true,
            status: true,
            priority: true,
            isFinancialDispute: true,
          },
        },
      },
    }),
  ]);

  return {
    conversations,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

export const startOrOpenConversation = async (
  actor: SupportPrincipalContext,
  payload: {
    participantRole?: unknown;
    clientId?: unknown;
    vendorId?: unknown;
    ticketId?: unknown;
    subject?: unknown;
  }
) => {
  if (
    typeof payload.ticketId === "string" &&
    isValidUuid(payload.ticketId)
  ) {
    const existingForTicket = await prisma.supportConversation.findUnique({
      where: { ticketId: payload.ticketId },
    });
    if (existingForTicket) {
      const allowed = await canActorAccessConversation(actor, existingForTicket.id);
      if (!allowed) throw new AppError("Forbidden.", 403);
      return getConversationMessagesAndContext(actor, existingForTicket.id, {});
    }
  }

  let participantRole: SupportRequesterRole;
  let clientId: string | null = null;
  let vendorId: string | null = null;

  if (actor.kind === "client") {
    participantRole = "CUSTOMER";
    clientId = actor.id;
  } else if (actor.kind === "vendor") {
    participantRole = "VENDOR";
    vendorId = actor.id;
  } else {
    const reqRole = String(payload.participantRole ?? "")
      .trim()
      .toUpperCase();
    if (reqRole === "CUSTOMER" && typeof payload.clientId === "string" && isValidUuid(payload.clientId)) {
      if (actor.kind === "support_staff" && !actorHasPermission(actor, "customer.live_chat")) {
        throw new AppError("Forbidden. Missing 'customer.live_chat' permission.", 403);
      }
      participantRole = "CUSTOMER";
      clientId = payload.clientId;
    } else if (reqRole === "VENDOR" && typeof payload.vendorId === "string" && isValidUuid(payload.vendorId)) {
      if (actor.kind === "support_staff" && !actorHasPermission(actor, "vendor.communicate")) {
        throw new AppError("Forbidden. Missing 'vendor.communicate' permission.", 403);
      }
      participantRole = "VENDOR";
      vendorId = payload.vendorId;
    } else {
      throw new AppError("Valid participantRole and target clientId/vendorId required.", 400);
    }
  }

  // Reuse an open conversation if customer/vendor already has one without a different ticket
  const existingOpen = await prisma.supportConversation.findFirst({
    where: {
      status: { in: ["OPEN", "ASSIGNED"] },
      ...(clientId ? { clientId } : { vendorId }),
    },
    orderBy: { updatedAt: "desc" },
  });
  if (existingOpen) {
    return getConversationMessagesAndContext(actor, existingOpen.id, {});
  }

  // Automatically create an associated SupportTicket so conversation has 1 permanent ticket identity
  const subject =
    typeof payload.subject === "string" && payload.subject.trim()
      ? payload.subject.trim()
      : `${participantRole === "VENDOR" ? "Vendor" : "Customer"} Live Support Chat`;

  const year = new Date().getUTCFullYear();
  const ticketNumber = `TKT-${year}-${crypto.randomInt(100000, 999999)}${crypto
    .randomBytes(1)
    .toString("hex")
    .toUpperCase()}`;

  const createdConvId = await runTransaction(async (tx) => {
    const assignedStaffId = actor.kind === "support_staff" ? actor.id : null;
    const ticket = await tx.supportTicket.create({
      data: {
        ticketNumber,
        requesterRole: participantRole,
        clientId,
        vendorId,
        assignedStaffId,
        title: subject,
        category: "OTHER",
        description: subject,
        priority: "NORMAL",
        status: assignedStaffId ? "ASSIGNED" : "OPEN",
        preferredContactMethod: "live_chat",
      },
    });

    const conv = await tx.supportConversation.create({
      data: {
        conversationCode: generateConversationCode(),
        ticketId: ticket.id,
        participantRole,
        clientId,
        vendorId,
        assignedStaffId,
        status: assignedStaffId ? "ASSIGNED" : "OPEN",
        priority: "NORMAL",
      },
    });

    await tx.supportTicketHistory.create({
      data: {
        ticketId: ticket.id,
        actorId: actor.id,
        actorRole: actor.kind,
        actorName: actor.name,
        action: "LIVE_CHAT_STARTED",
        note: `Conversation ${conv.conversationCode} initiated`,
      },
    });

    return conv.id;
  });

  emitRealtimeEvent({
    event: "conversation_updated",
    payload: { action: "created", conversationId: createdConvId },
    vendorId: vendorId ?? undefined,
    clientId: clientId ?? undefined,
    includeAdmins: true,
    includeSupportStaff: true,
  });

  return getConversationMessagesAndContext(actor, createdConvId, {});
};

export const getConversationMessagesAndContext = async (
  actor: SupportPrincipalContext,
  conversationId: string,
  query: Record<string, unknown>
) => {
  const allowed = await canActorAccessConversation(actor, conversationId);
  if (!allowed) {
    throw new AppError("Forbidden. Cannot access this conversation.", 403);
  }

  const conversation = await prisma.supportConversation.findUnique({
    where: { id: conversationId },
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
          businessType: true,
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
          effectiveCommissionRate: true,
        },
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
      ticket: {
        select: {
          id: true,
          ticketNumber: true,
          title: true,
          category: true,
          status: true,
          priority: true,
          isFinancialDispute: true,
          relatedOrderId: true,
          relatedTopUpId: true,
          relatedWithdrawalId: true,
          createdAt: true,
        },
      },
    },
  });
  if (!conversation) {
    throw new AppError("Conversation not found.", 404);
  }

  const limit = Math.min(100, Math.max(10, Number(query.limit ?? 40) || 40));
  const beforeCreatedAt =
    typeof query.before === "string" && !Number.isNaN(new Date(query.before).getTime())
      ? new Date(query.before)
      : undefined;
  const search = typeof query.search === "string" ? query.search.trim() : "";
  const isSupportOrAdmin =
    actor.kind === "support_staff" ||
    actor.kind === "admin" ||
    actor.kind === "super_admin";

  const msgWhere: Prisma.SupportMessageWhereInput = {
    conversationId,
    ...(!isSupportOrAdmin ? { isInternal: false } : {}),
    ...(beforeCreatedAt ? { createdAt: { lt: beforeCreatedAt } } : {}),
    ...(search ? { body: { contains: search, mode: "insensitive" } } : {}),
  };

  const messagesDesc = await prisma.supportMessage.findMany({
    where: msgWhere,
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      replyToMessage: {
        select: { id: true, senderName: true, senderType: true, body: true },
      },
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
  });

  const messages = messagesDesc.reverse().map((m) => ({
    ...m,
    attachments: m.attachments.map((att) => ({
      ...att,
      accessPath: `/support/attachments/${att.id}/access`,
    })),
  }));

  // Right-panel context for Support Staff / Super Admin respecting RBAC
  let context: Record<string, unknown> = {};
  if (isSupportOrAdmin) {
    if (conversation.participantRole === "CUSTOMER" && conversation.clientId) {
      const canSeeOrders =
        actor.kind !== "support_staff" ||
        actorHasPermission(actor, "customer.view_orders");
      const [orders, previousTickets] = await Promise.all([
        canSeeOrders
          ? prisma.clientTransaction.findMany({
              where: { clientId: conversation.clientId },
              orderBy: { createdAt: "desc" },
              take: 8,
              select: {
                id: true,
                transactionId: true,
                requestedAmount: true,
                status: true,
                createdAt: true,
              },
            })
          : [],
        prisma.supportTicket.findMany({
          where: { clientId: conversation.clientId, isDeleted: false },
          orderBy: { createdAt: "desc" },
          take: 6,
          select: { id: true, ticketNumber: true, title: true, status: true, createdAt: true },
        }),
      ]);
      context = { orders, previousTickets };
    } else if (conversation.participantRole === "VENDOR" && conversation.vendorId) {
      const canSeeTx =
        actor.kind !== "support_staff" ||
        actorHasPermission(actor, "vendor.view_transactions") ||
        actorHasPermission(actor, "financial.view_requests");
      const [topUps, withdrawals, previousTickets] = await Promise.all([
        canSeeTx
          ? prisma.topUpRequest.findMany({
              where: { vendorId: conversation.vendorId },
              orderBy: { createdAt: "desc" },
              take: 6,
              select: { id: true, topUpId: true, requestedAmount: true, status: true, createdAt: true },
            })
          : [],
        canSeeTx
          ? prisma.vendorWithdrawal.findMany({
              where: { vendorId: conversation.vendorId },
              orderBy: { createdAt: "desc" },
              take: 6,
              select: { id: true, withdrawalId: true, amount: true, status: true, createdAt: true },
            })
          : [],
        prisma.supportTicket.findMany({
          where: { vendorId: conversation.vendorId, isDeleted: false },
          orderBy: { createdAt: "desc" },
          take: 6,
          select: { id: true, ticketNumber: true, title: true, status: true, createdAt: true },
        }),
      ]);
      context = { topUps, withdrawals, previousTickets };
    }
  }

  return {
    conversation,
    messages,
    hasMore: messagesDesc.length === limit,
    context,
  };
};

export const sendMessageToConversation = async (
  actor: SupportPrincipalContext,
  conversationId: string,
  payload: {
    body?: unknown;
    clientMessageId?: unknown;
    replyToMessageId?: unknown;
    isInternal?: unknown;
  },
  files: Express.Multer.File[] = [],
  ipAddress: string | null = null
) => {
  const allowed = await canActorAccessConversation(actor, conversationId);
  if (!allowed) {
    throw new AppError("Forbidden. Access denied to conversation.", 403);
  }

  const isInternal = Boolean(payload.isInternal);
  if (isInternal && (actor.kind === "client" || actor.kind === "vendor")) {
    throw new AppError("Requesters cannot post internal staff notes.", 403);
  }
  if (
    isInternal &&
    actor.kind === "support_staff" &&
    !actorHasPermission(actor, "tickets.add_internal_notes")
  ) {
    throw new AppError("Forbidden. Missing 'tickets.add_internal_notes' permission.", 403);
  }

  const body = typeof payload.body === "string" ? payload.body.trim() : "";
  if (!body && files.length === 0) {
    throw new AppError("Message text or attachment is required.", 400);
  }

  const conv = await prisma.supportConversation.findUnique({
    where: { id: conversationId },
  });
  if (!conv) throw new AppError("Conversation not found.", 404);
  if (conv.status === "CLOSED") {
    throw new AppError("Conversation is closed. Reopen it before messaging.", 400);
  }

  if (actor.kind === "support_staff") {
    const canChat =
      conv.participantRole === "CUSTOMER"
        ? actorHasPermission(actor, "customer.live_chat") ||
          actorHasPermission(actor, "customer.reply")
        : actorHasPermission(actor, "vendor.communicate");
    if (!canChat && !isInternal) {
      throw new AppError("Forbidden. Missing communication permission.", 403);
    }
  }

  const clientMessageId =
    typeof payload.clientMessageId === "string" && payload.clientMessageId.trim()
      ? payload.clientMessageId.trim().slice(0, 100)
      : null;

  // Deduplication check
  if (clientMessageId) {
    const dup = await prisma.supportMessage.findFirst({
      where: { conversationId, clientMessageId },
      include: {
        replyToMessage: {
          select: { id: true, senderName: true, senderType: true, body: true },
        },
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
    });
    if (dup) {
      return {
        message: {
          ...dup,
          attachments: dup.attachments.map((att) => ({
            ...att,
            accessPath: `/support/attachments/${att.id}/access`,
          })),
        },
        deduplicated: true,
      };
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

  const replyToMessageId =
    typeof payload.replyToMessageId === "string" && isValidUuid(payload.replyToMessageId)
      ? payload.replyToMessageId
      : null;

  const isSupportSide =
    actor.kind === "support_staff" ||
    actor.kind === "admin" ||
    actor.kind === "super_admin";

  const senderType =
    actor.kind === "vendor"
      ? "VENDOR"
      : actor.kind === "client"
        ? "CUSTOMER"
        : actor.kind === "support_staff"
          ? "SUPPORT_STAFF"
          : "SUPER_ADMIN";

  const now = new Date();
  const saved = await runTransaction(async (tx) => {
    const msg = await tx.supportMessage.create({
      data: {
        conversationId,
        ticketId: conv.ticketId,
        clientMessageId,
        senderType,
        senderId: actor.id,
        senderName: actor.name,
        staffId: actor.kind === "support_staff" ? actor.id : null,
        adminId:
          (actor.kind === "super_admin" || actor.kind === "admin") &&
          isValidUuid(actor.id)
            ? actor.id
            : null,
        messageType: replyToMessageId
          ? "REPLY"
          : uploadedAttachments.length > 0 && !body
            ? "ATTACHMENT"
            : "TEXT",
        body: body || `Shared ${uploadedAttachments.length} attachment(s)`,
        replyToMessageId,
        deliveryStatus: "SENT",
        isInternal,
      },
    });

    for (const att of uploadedAttachments) {
      const savedAtt = await tx.supportAttachment.create({
        data: {
          ticketId: conv.ticketId,
          messageId: msg.id,
          conversationId,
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
          isPrivateFinancialEvidence: true,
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

    if (isInternal && conv.ticketId) {
      await tx.supportInternalNote.create({
        data: {
          ticketId: conv.ticketId,
          conversationId,
          authorActorId: actor.id,
          authorRole: actor.kind,
          authorName: actor.name,
          staffId: actor.kind === "support_staff" ? actor.id : null,
          adminId:
            (actor.kind === "super_admin" || actor.kind === "admin") &&
            isValidUuid(actor.id)
              ? actor.id
              : null,
          content: body,
        },
      });
    }

    if (!isInternal) {
      await tx.supportConversation.update({
        where: { id: conversationId },
        data: {
          lastMessagePreview: (body || "Attachment").slice(0, 140),
          lastMessageAt: now,
          ...(isSupportSide
            ? { unreadByUser: { increment: 1 } }
            : { unreadBySupport: { increment: 1 } }),
        },
      });
    }

    if (conv.ticketId && !isInternal) {
      await tx.supportTicket.update({
        where: { id: conv.ticketId },
        data: {
          lastActivityAt: now,
          ...(isSupportSide ? { firstRespondedAt: now } : {}),
        },
      });
    }

    return tx.supportMessage.findUniqueOrThrow({
      where: { id: msg.id },
      include: {
        replyToMessage: {
          select: { id: true, senderName: true, senderType: true, body: true },
        },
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
    });
  });

  const payloadMessage = {
    ...saved,
    attachments: saved.attachments.map((att) => ({
      ...att,
      accessPath: `/support/attachments/${att.id}/access`,
    })),
  };

  // Persist first, then broadcast strictly to authorized sockets
  emitToConversationRoom(
    conversationId,
    "new_message",
    { conversationId, message: payloadMessage },
    { staffOnly: isInternal }
  );

  if (!isInternal) {
    emitRealtimeEvent({
      event: "conversation_updated",
      payload: {
        conversationId,
        lastMessagePreview: payloadMessage.body.slice(0, 140),
        lastMessageAt: now.toISOString(),
      },
      vendorId: conv.vendorId ?? undefined,
      clientId: conv.clientId ?? undefined,
      staffId: conv.assignedStaffId ?? undefined,
      includeAdmins: true,
      includeSupportStaff: !conv.assignedStaffId,
    });

    if (isSupportSide) {
      if (conv.vendorId) {
        await createSupportNotification({
          recipientRole: "VENDOR",
          vendorId: conv.vendorId,
          category: "chat",
          eventType: "new_chat_message",
          title: `New Support Message`,
          message: body.slice(0, 120) || "Sent an attachment",
          ticketId: conv.ticketId,
          conversationId,
          pushToMobile: true,
        });
      } else if (conv.clientId) {
        await createSupportNotification({
          recipientRole: "CUSTOMER",
          clientId: conv.clientId,
          category: "chat",
          eventType: "new_chat_message",
          title: `New Support Message`,
          message: body.slice(0, 120) || "Sent an attachment",
          ticketId: conv.ticketId,
          conversationId,
          pushToMobile: true,
        });
      }
    } else {
      await notifyEligibleSupportStaff({
        assignedStaffId: conv.assignedStaffId,
        permissionKey:
          conv.participantRole === "VENDOR"
            ? "vendor.communicate"
            : "customer.live_chat",
        category: "chat",
        eventType: "new_chat_message",
        title: `New Live Chat Message (${conv.conversationCode})`,
        message: `${actor.name}: ${body.slice(0, 120) || "Attachment"}`,
        ticketId: conv.ticketId,
        conversationId,
      });
    }
  }

  return { message: payloadMessage, deduplicated: false };
};

export const markConversationMessagesDelivered = async (
  actor: SupportPrincipalContext | SocketPrincipal,
  conversationId: string,
  messageIds?: string[]
) => {
  const allowed = await canActorAccessConversation(actor, conversationId);
  if (!allowed) throw new AppError("Forbidden.", 403);

  const isUser = actor.kind === "client" || actor.kind === "vendor";
  const now = new Date();
  const res = await prisma.supportMessage.updateMany({
    where: {
      conversationId,
      ...(messageIds && messageIds.length > 0 ? { id: { in: messageIds } } : {}),
      senderType: isUser
        ? { in: ["SUPPORT_STAFF", "SUPER_ADMIN", "SYSTEM"] }
        : { in: ["CUSTOMER", "VENDOR"] },
      deliveryStatus: "SENT",
    },
    data: {
      deliveryStatus: "DELIVERED",
      deliveredAt: now,
    },
  });

  if (res.count > 0) {
    emitToConversationRoom(conversationId, "message_delivered", {
      conversationId,
      deliveredAt: now.toISOString(),
    });
  }
  return { updatedCount: res.count };
};

export const markConversationRead = async (
  actor: SupportPrincipalContext | SocketPrincipal,
  conversationId: string
) => {
  const allowed = await canActorAccessConversation(actor, conversationId);
  if (!allowed) throw new AppError("Forbidden.", 403);

  const isUser = actor.kind === "client" || actor.kind === "vendor";
  const now = new Date();

  const res = await runTransaction(async (tx) => {
    const updated = await tx.supportMessage.updateMany({
      where: {
        conversationId,
        senderType: isUser
          ? { in: ["SUPPORT_STAFF", "SUPER_ADMIN", "SYSTEM"] }
          : { in: ["CUSTOMER", "VENDOR"] },
        deliveryStatus: { not: "READ" },
      },
      data: {
        deliveryStatus: "READ",
        readAt: now,
      },
    });

    await tx.supportConversation.update({
      where: { id: conversationId },
      data: isUser ? { unreadByUser: 0 } : { unreadBySupport: 0 },
    });

    return updated;
  });

  emitToConversationRoom(conversationId, "message_read", {
    conversationId,
    readByKind: actor.kind,
    readAt: now.toISOString(),
  });

  return { updatedCount: res.count };
};

export const assignConversation = async (
  actor: SupportPrincipalContext,
  conversationId: string,
  payload: { staffId?: unknown }
) => {
  if (actor.kind === "client" || actor.kind === "vendor") {
    throw new AppError("Forbidden.", 403);
  }
  if (actor.kind === "support_staff" && !actorHasPermission(actor, "tickets.assign")) {
    throw new AppError("Forbidden. Missing 'tickets.assign' permission.", 403);
  }
  const staffId =
    typeof payload.staffId === "string" && isValidUuid(payload.staffId)
      ? payload.staffId
      : "";
  if (!staffId) throw new AppError("Valid staffId required.", 400);

  const conv = await prisma.supportConversation.update({
    where: { id: conversationId },
    data: { assignedStaffId: staffId, status: "ASSIGNED" },
  });

  if (conv.ticketId) {
    await prisma.supportTicket.update({
      where: { id: conv.ticketId },
      data: { assignedStaffId: staffId, status: "ASSIGNED" },
    });
  }

  emitRealtimeEvent({
    event: "conversation_assigned",
    payload: { conversationId, assignedStaffId: staffId },
    staffId,
    includeAdmins: true,
  });

  return { conversation: conv };
};

export const setConversationClosedState = async (
  actor: SupportPrincipalContext,
  conversationId: string,
  closed: boolean
) => {
  const allowed = await canActorAccessConversation(actor, conversationId);
  if (!allowed) throw new AppError("Forbidden.", 403);

  const conv = await prisma.supportConversation.findUnique({
    where: { id: conversationId },
  });
  if (!conv) throw new AppError("Conversation not found.", 404);

  const now = new Date();
  const updated = await prisma.supportConversation.update({
    where: { id: conversationId },
    data: closed
      ? { status: "CLOSED", closedAt: now }
      : { status: conv.assignedStaffId ? "ASSIGNED" : "OPEN", reopenedAt: now },
  });

  emitRealtimeEvent({
    event: closed ? "conversation_closed" : "conversation_reopened",
    payload: { conversationId, status: updated.status },
    conversationId,
    vendorId: conv.vendorId ?? undefined,
    clientId: conv.clientId ?? undefined,
    staffId: conv.assignedStaffId ?? undefined,
    includeAdmins: true,
  });

  return { conversation: updated };
};

export const accessProtectedAttachment = async (
  actor: SupportPrincipalContext,
  attachmentId: string,
  mode: "preview" | "download",
  meta: { ipAddress?: string | null; userAgent?: string | null }
) => {
  const att = await prisma.supportAttachment.findUnique({
    where: { id: attachmentId },
    include: {
      ticket: {
        select: {
          id: true,
          requesterRole: true,
          clientId: true,
          vendorId: true,
          assignedStaffId: true,
          isFinancialDispute: true,
        },
      },
      conversation: {
        select: {
          id: true,
          participantRole: true,
          clientId: true,
          vendorId: true,
          assignedStaffId: true,
        },
      },
    },
  });

  if (!att) {
    throw new AppError("Attachment not found.", 404);
  }

  let authorized = false;
  if (actor.kind === "super_admin" || actor.kind === "admin") {
    authorized = true;
  } else if (actor.kind === "client") {
    authorized =
      att.uploadedById === actor.id ||
      att.ticket?.clientId === actor.id ||
      att.conversation?.clientId === actor.id;
  } else if (actor.kind === "vendor") {
    authorized =
      att.uploadedById === actor.id ||
      att.ticket?.vendorId === actor.id ||
      att.conversation?.vendorId === actor.id;
  } else if (actor.kind === "support_staff") {
    const isAssigned =
      att.ticket?.assignedStaffId === actor.id ||
      att.conversation?.assignedStaffId === actor.id;
    const canViewAll = actorHasPermission(actor, "tickets.view_all");
    const needsFin = att.isPrivateFinancialEvidence;
    const hasProofPerm =
      actorHasPermission(actor, "financial.view_proofs") ||
      actorHasPermission(actor, "vendor.view_proofs");
    const hasRoleView =
      (att.ticket?.requesterRole === "CUSTOMER" &&
        actorHasPermission(actor, "customer.view_complaints")) ||
      (att.ticket?.requesterRole === "VENDOR" &&
        actorHasPermission(actor, "vendor.view_complaints"));
    authorized = (isAssigned || (canViewAll && hasRoleView)) && (!needsFin || hasProofPerm || isAssigned);
  }

  if (!authorized) {
    throw new AppError("Forbidden. You are not authorized to access this document.", 403);
  }

  await prisma.supportAttachmentAccessLog.create({
    data: {
      attachmentId: att.id,
      accessedByRole: actor.kind,
      accessedById: actor.id,
      action: mode === "download" ? "DOWNLOAD" : "PREVIEW",
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
    },
  });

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
    action: `SUPPORT_ATTACHMENT_${mode.toUpperCase()}`,
    targetType: "SupportAttachment",
    targetId: att.id,
    metadata: { filename: att.sanitizedFilename, ticketId: att.ticketId },
    ipAddress: meta.ipAddress ?? null,
  });

  const resourceType =
    att.cloudinaryResourceType === "video" || att.cloudinaryResourceType === "raw"
      ? att.cloudinaryResourceType
      : "image";

  const signedUrl = getSignedAuthenticatedCloudinaryUrl(
    att.cloudinaryPublicId,
    resourceType,
    180,
    mode === "download" ? att.sanitizedFilename : undefined
  );

  return {
    signedUrl,
    filename: att.sanitizedFilename,
    mimeType: att.mimeType,
    fileSizeBytes: att.fileSizeBytes,
    expiresInSeconds: 180,
  };
};
