import type { Server as HttpServer } from "node:http";
import jwt from "jsonwebtoken";
import { Server as SocketIOServer, type Socket } from "socket.io";
import { buildAllowedOriginSet, isOriginAllowed } from "../config/cors.js";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { getSupabaseAdminClient } from "../services/adminAuth.service.js";
import { getVendorById } from "../services/vendorAuth.service.js";

export type RealtimeEventName =
  | "topup:updated"
  | "confirmation:updated"
  | "destination:updated"
  | "withdrawal:updated"
  | "client_payment:updated"
  | "wallet:updated"
  | "vendor:updated"
  | "tier:updated"
  | "queue:updated"
  | "client:updated"
  | "website:inquiry_updated"
  | "website:settings_updated"
  | "website:blog_updated"
  | "website:review_updated"
  | "website:blogger_updated"
  | "notification:new"
  | "notification:unread_count"
  | "broadcast:updated"
  | "new_ticket"
  | "ticket_assigned"
  | "ticket_escalated"
  | "support_ticket:updated"
  | "new_support_notification"
  | "new_message"
  | "message_delivered"
  | "message_read"
  | "typing_start"
  | "typing_stop"
  | "conversation_assigned"
  | "conversation_updated"
  | "conversation_closed"
  | "conversation_reopened"
  | "support_presence:updated"
  | "support_staff:permissions_updated"
  | "support_staff:status_updated"
  | "financial_audit:updated";

export type SocketPrincipal =
  | {
      kind: "admin";
      id: string;
      role: "admin" | "super_admin";
      email?: string;
    }
  | {
      kind: "support_staff";
      id: string;
      role: "support_staff";
      staffCode: string;
      name: string;
      email: string;
      permissions: string[];
    }
  | {
      kind: "vendor";
      id: string;
      role: "vendor";
      email: string;
      name?: string;
    }
  | {
      kind: "client";
      id: string;
      role: "client";
      email: string;
      name?: string;
    }
  | {
      kind: "blogger";
      id: string;
      role: "blogger";
      email: string;
    }
  | {
      kind: "public";
      id: string;
      role: "public";
    };

export interface SupportSocketHandlers {
  verifyConversationAccess: (
    principal: SocketPrincipal,
    conversationId: string
  ) => Promise<boolean>;
  persistAndBroadcastMessage: (
    principal: SocketPrincipal,
    payload: {
      conversationId: string;
      body: string;
      clientMessageId?: string;
      replyToMessageId?: string;
      isInternal?: boolean;
    }
  ) => Promise<{
    message: Record<string, unknown>;
    deduplicated: boolean;
  }>;
  markMessagesDelivered: (
    principal: SocketPrincipal,
    payload: { conversationId: string; messageIds?: string[] }
  ) => Promise<{ updatedCount: number }>;
  markConversationRead: (
    principal: SocketPrincipal,
    payload: { conversationId: string }
  ) => Promise<{ updatedCount: number }>;
  onSupportStaffPresenceChange?: (
    staffId: string,
    status: "ONLINE" | "OFFLINE"
  ) => Promise<void>;
}

let supportHandlers: SupportSocketHandlers | null = null;

export const registerSupportSocketHandlers = (
  handlers: SupportSocketHandlers
): void => {
  supportHandlers = handlers;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_ORIGINS = buildAllowedOriginSet();

let ioInstance: SocketIOServer | null = null;

const readCookie = (
  cookieHeader: string | undefined,
  name: string
): string | null => {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    if (part.slice(0, eq).trim() === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
};

const extractHandshakeToken = (socket: Socket): string | null => {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === "string" && authToken.trim()) {
    const raw = authToken.trim();
    return raw.startsWith("Bearer ") ? raw.slice(7).trim() : raw;
  }

  const authHeader = socket.handshake.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    const raw = authHeader.slice(7).trim();
    if (raw) return raw;
  }

  const cookieToken = readCookie(
    socket.handshake.headers.cookie,
    "moffin_admin_token"
  );
  if (cookieToken && cookieToken.trim()) {
    return cookieToken.trim();
  }
  const supportCookieToken = readCookie(
    socket.handshake.headers.cookie,
    "moffin_support_token"
  );
  if (supportCookieToken && supportCookieToken.trim()) {
    return supportCookieToken.trim();
  }
  const bloggerCookieToken = readCookie(
    socket.handshake.headers.cookie,
    "moffin_blogger_token"
  );
  return bloggerCookieToken && bloggerCookieToken.trim()
    ? bloggerCookieToken.trim()
    : null;
};

const verifySocketPrincipal = async (
  socket: Socket
): Promise<SocketPrincipal> => {
  const configuredApiKey = process.env.ADMIN_API_KEY?.trim();
  const providedApiKey = socket.handshake.headers["x-admin-api-key"];
  if (
    configuredApiKey &&
    typeof providedApiKey === "string" &&
    providedApiKey.trim() === configuredApiKey
  ) {
    const requestedRole = socket.handshake.headers["x-admin-role"];
    const role = requestedRole === "super_admin" ? "super_admin" : "admin";
    return { kind: "admin", id: "admin-api-key", role };
  }

  const token = extractHandshakeToken(socket);
  if (!token) {
    if (socket.handshake.auth?.publicWebsite === true) {
      return { kind: "public", id: socket.id, role: "public" };
    }
    throw new Error("Authentication token required");
  }

  // 1. Try local backend-signed JWT (vendor or admin)
  let decoded: {
    id?: string;
    role?: string;
    email?: string;
    purpose?: string;
  } | null = null;

  try {
    decoded = jwt.verify(token, env.jwtSecret) as {
      id?: string;
      role?: string;
      email?: string;
      purpose?: string;
    };
  } catch {
    decoded = null;
  }

  if (decoded) {
    if (decoded.purpose === "superadmin_otp_challenge") {
      throw new Error("OTP verification pending");
    }

    if (decoded.role === "admin" || decoded.role === "super_admin") {
      if (decoded.id && UUID_REGEX.test(decoded.id.trim())) {
        const dbAdmin = await prisma.adminAccount.findUnique({
          where: { id: decoded.id },
          select: { id: true, role: true, email: true, isActive: true },
        });
        if (dbAdmin) {
          if (!dbAdmin.isActive) {
            throw new Error("Administrator account deactivated");
          }
          if (dbAdmin.role !== "admin" && dbAdmin.role !== "super_admin") {
            throw new Error("Administrator privileges required");
          }
          return {
            kind: "admin",
            id: dbAdmin.id,
            role: dbAdmin.role,
            email: dbAdmin.email,
          };
        }
      }
      return {
        kind: "admin",
        id: decoded.id || "admin",
        role: decoded.role,
        email: decoded.email,
      };
    }

    if (decoded.role === "blogger" && decoded.id) {
      const blogger = await prisma.bloggerAccount.findUnique({
        where: { id: decoded.id },
        select: { id: true, email: true, isActive: true },
      });
      if (!blogger || !blogger.isActive) {
        throw new Error("Blogger account not found or deactivated");
      }
      return {
        kind: "blogger",
        id: blogger.id,
        role: "blogger",
        email: blogger.email,
      };
    }

    if (decoded.role === "support_staff" && decoded.id && UUID_REGEX.test(decoded.id.trim())) {
      if (decoded.purpose === "support_mfa_challenge") {
        throw new Error("MFA verification pending");
      }
      const staff = await prisma.supportStaff.findUnique({
        where: { id: decoded.id },
        include: {
          role: {
            select: {
              isActive: true,
              permissions: {
                include: { permission: { select: { key: true } } },
              },
            },
          },
          permissions: {
            include: { permission: { select: { key: true } } },
          },
        },
      });
      if (!staff || !staff.isActive || staff.status !== "ACTIVE") {
        throw new Error("Support staff account is inactive or suspended");
      }
      const permSet = new Set<string>();
      if (staff.role?.isActive) {
        for (const rp of staff.role.permissions) {
          if (rp.permission?.key) permSet.add(rp.permission.key);
        }
      }
      for (const sp of staff.permissions) {
        if (!sp.permission?.key) continue;
        if (sp.granted) permSet.add(sp.permission.key);
        else permSet.delete(sp.permission.key);
      }
      return {
        kind: "support_staff",
        id: staff.id,
        role: "support_staff",
        staffCode: staff.staffCode,
        name: staff.name,
        email: staff.email,
        permissions: Array.from(permSet),
      };
    }

    if (decoded.role === "vendor" && decoded.id) {
      const vendor = await getVendorById(decoded.id);
      if (!vendor) {
        throw new Error("Vendor account not found");
      }
      if (!vendor.isActive || !vendor.isEmailVerified) {
        throw new Error("Vendor account is not active or email unverified");
      }
      return {
        kind: "vendor",
        id: vendor.id,
        role: "vendor",
        email: vendor.email,
        name: `${vendor.firstName} ${vendor.lastName}`.trim() || vendor.email,
      };
    }

    if (decoded.role === "client" && decoded.id && UUID_REGEX.test(decoded.id.trim())) {
      const client = await prisma.clientAccount.findUnique({
        where: { id: decoded.id },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          status: true,
          isActive: true,
          isBlocked: true,
        },
      });
      if (!client || client.isBlocked || !client.isActive || client.status !== "active") {
        throw new Error("Client account not found or inactive");
      }
      return {
        kind: "client",
        id: client.id,
        role: "client",
        email: client.email,
        name: `${client.firstName} ${client.lastName}`.trim() || client.email,
      };
    }

    throw new Error("Unsupported token role");
  }

  // 2. Fallback: Supabase Auth admin session JWT (e.g. HttpOnly cookie after browser reload)
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw new Error("Invalid or expired authentication token");
  }

  const supabaseAdmin = getSupabaseAdminClient();
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) {
    throw new Error("Invalid or expired authentication token");
  }

  const email = data.user.email?.toLowerCase().trim() ?? "";
  const dbAdmin = await prisma.adminAccount.findFirst({
    where: {
      OR: [
        { supabaseUserId: data.user.id },
        ...(email ? [{ email }] : []),
      ],
    },
    select: {
      id: true,
      role: true,
      email: true,
      isActive: true,
    },
  });

  if (
    !dbAdmin ||
    !dbAdmin.isActive ||
    (dbAdmin.role !== "admin" && dbAdmin.role !== "super_admin")
  ) {
    throw new Error("Administrator privileges required");
  }

  return {
    kind: "admin",
    id: dbAdmin.id,
    role: dbAdmin.role,
    email: dbAdmin.email,
  };
};

export const initSocketServer = (httpServer: HttpServer): SocketIOServer => {
  if (ioInstance) {
    return ioInstance;
  }

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isOriginAllowed(origin, ALLOWED_ORIGINS)) {
          callback(null, true);
          return;
        }
        callback(new Error("Origin not allowed by CORS"));
      },
      credentials: true,
    },
    transports: ["websocket", "polling"],
    pingInterval: 25000,
    pingTimeout: 20000,
  });

  io.use(async (socket, next) => {
    try {
      const principal = await verifySocketPrincipal(socket);
      socket.data.principal = principal;
      next();
    } catch (err) {
      next(
        err instanceof Error ? err : new Error("Socket authentication failed")
      );
    }
  });

  io.on("connection", (socket) => {
    const principal = socket.data.principal as SocketPrincipal | undefined;
    if (!principal) {
      socket.disconnect(true);
      return;
    }

    if (principal.kind === "admin") {
      void socket.join("admins");
      void socket.join(`admin:${principal.id}`);
      if (principal.role === "super_admin") {
        void socket.join("super_admins");
      }
    } else if (principal.kind === "support_staff") {
      void socket.join("support_staff");
      void socket.join(`support_staff:${principal.id}`);
      void supportHandlers
        ?.onSupportStaffPresenceChange?.(principal.id, "ONLINE")
        .catch(() => undefined);
    } else if (principal.kind === "vendor") {
      void socket.join(`vendor:${principal.id}`);
      void socket.join("vendors");
    } else if (principal.kind === "client") {
      void socket.join(`client:${principal.id}`);
      void socket.join("clients");
    } else if (principal.kind === "blogger") {
      void socket.join(`blogger:${principal.id}`);
      void socket.join("bloggers");
    } else if (principal.kind === "public") {
      void socket.join("public_website");
    }

    socket.emit("socket:ready", {
      kind: principal.kind,
      role: principal.role,
      id: principal.id,
      connectedAt: new Date().toISOString(),
    });

    socket.on(
      "join_conversation",
      async (
        payload: { conversationId?: unknown } | undefined,
        ack?: (res: { ok: boolean; error?: string }) => void
      ) => {
        const conversationId =
          typeof payload?.conversationId === "string"
            ? payload.conversationId.trim()
            : "";
        if (!UUID_REGEX.test(conversationId)) {
          ack?.({ ok: false, error: "Invalid conversationId" });
          return;
        }
        try {
          const allowed = supportHandlers
            ? await supportHandlers.verifyConversationAccess(principal, conversationId)
            : false;
          if (!allowed) {
            ack?.({ ok: false, error: "Access denied to conversation" });
            return;
          }
          await socket.join(`conversation:${conversationId}`);
          ack?.({ ok: true });
        } catch (err) {
          ack?.({
            ok: false,
            error: err instanceof Error ? err.message : "Failed to join conversation",
          });
        }
      }
    );

    socket.on(
      "leave_conversation",
      async (
        payload: { conversationId?: unknown } | undefined,
        ack?: (res: { ok: boolean }) => void
      ) => {
        const conversationId =
          typeof payload?.conversationId === "string"
            ? payload.conversationId.trim()
            : "";
        if (UUID_REGEX.test(conversationId)) {
          await socket.leave(`conversation:${conversationId}`);
        }
        ack?.({ ok: true });
      }
    );

    socket.on(
      "send_message",
      async (
        payload: {
          conversationId?: unknown;
          body?: unknown;
          clientMessageId?: unknown;
          replyToMessageId?: unknown;
          isInternal?: unknown;
        },
        ack?: (res: { ok: boolean; message?: Record<string, unknown>; deduplicated?: boolean; error?: string }) => void
      ) => {
        const conversationId =
          typeof payload?.conversationId === "string"
            ? payload.conversationId.trim()
            : "";
        const body = typeof payload?.body === "string" ? payload.body : "";
        if (!UUID_REGEX.test(conversationId) || !body.trim()) {
          ack?.({ ok: false, error: "conversationId and message body are required" });
          return;
        }
        if (!supportHandlers) {
          ack?.({ ok: false, error: "Support messaging service unavailable" });
          return;
        }
        try {
          const result = await supportHandlers.persistAndBroadcastMessage(principal, {
            conversationId,
            body,
            clientMessageId:
              typeof payload?.clientMessageId === "string"
                ? payload.clientMessageId
                : undefined,
            replyToMessageId:
              typeof payload?.replyToMessageId === "string"
                ? payload.replyToMessageId
                : undefined,
            isInternal: Boolean(payload?.isInternal),
          });
          ack?.({ ok: true, ...result });
        } catch (err) {
          ack?.({
            ok: false,
            error: err instanceof Error ? err.message : "Failed to send message",
          });
        }
      }
    );

    socket.on(
      "message_delivered",
      async (
        payload: { conversationId?: unknown; messageIds?: unknown },
        ack?: (res: { ok: boolean; updatedCount?: number }) => void
      ) => {
        const conversationId =
          typeof payload?.conversationId === "string"
            ? payload.conversationId.trim()
            : "";
        if (!UUID_REGEX.test(conversationId) || !supportHandlers) {
          ack?.({ ok: false });
          return;
        }
        try {
          const ids = Array.isArray(payload.messageIds)
            ? payload.messageIds.filter(
                (v): v is string => typeof v === "string" && UUID_REGEX.test(v)
              )
            : undefined;
          const res = await supportHandlers.markMessagesDelivered(principal, {
            conversationId,
            messageIds: ids,
          });
          ack?.({ ok: true, updatedCount: res.updatedCount });
        } catch {
          ack?.({ ok: false });
        }
      }
    );

    socket.on(
      "message_read",
      async (
        payload: { conversationId?: unknown },
        ack?: (res: { ok: boolean; updatedCount?: number }) => void
      ) => {
        const conversationId =
          typeof payload?.conversationId === "string"
            ? payload.conversationId.trim()
            : "";
        if (!UUID_REGEX.test(conversationId) || !supportHandlers) {
          ack?.({ ok: false });
          return;
        }
        try {
          const res = await supportHandlers.markConversationRead(principal, {
            conversationId,
          });
          ack?.({ ok: true, updatedCount: res.updatedCount });
        } catch {
          ack?.({ ok: false });
        }
      }
    );

    const handleTypingEvent = (
      evtName: "typing_start" | "typing_stop",
      payload: { conversationId?: unknown } | undefined
    ) => {
      const conversationId =
        typeof payload?.conversationId === "string"
          ? payload.conversationId.trim()
          : "";
      if (!UUID_REGEX.test(conversationId)) return;
      const room = `conversation:${conversationId}`;
      if (!socket.rooms.has(room)) return;
      socket.to(room).emit(evtName, {
        conversationId,
        actorId: principal.id,
        actorKind: principal.kind,
        actorName:
          "name" in principal && principal.name ? principal.name : principal.role,
        timestamp: new Date().toISOString(),
      });
    };

    socket.on("typing_start", (payload) => handleTypingEvent("typing_start", payload));
    socket.on("typing_stop", (payload) => handleTypingEvent("typing_stop", payload));

    socket.on("disconnect", () => {
      if (principal.kind === "support_staff") {
        const room = ioInstance?.sockets.adapter.rooms.get(
          `support_staff:${principal.id}`
        );
        if (!room || room.size === 0) {
          void supportHandlers
            ?.onSupportStaffPresenceChange?.(principal.id, "OFFLINE")
            .catch(() => undefined);
        }
      }
    });
  });

  // Redis horizontal scaling adapter hook: set REDIS_URL + install `@socket.io/redis-adapter` + `redis`
  // and call `configureSocketRedisAdapter` during bootstrap in multi-instance deployments.
  ioInstance = io;
  return io;
};

export const configureSocketRedisAdapter = async (
  adapterFactory: Parameters<SocketIOServer["adapter"]>[0]
): Promise<void> => {
  if (!ioInstance) return;
  ioInstance.adapter(adapterFactory);
};

export const disconnectSupportStaffSockets = (staffId: string): void => {
  if (!ioInstance) return;
  ioInstance.in(`support_staff:${staffId}`).emit("support_staff:status_updated", {
    staffId,
    status: "REVOKED",
    timestamp: new Date().toISOString(),
  });
  ioInstance.in(`support_staff:${staffId}`).disconnectSockets(true);
};

export const emitToConversationRoom = (
  conversationId: string,
  event: RealtimeEventName,
  payload: Record<string, unknown>,
  options: { staffOnly?: boolean } = {}
): void => {
  if (!ioInstance) return;
  const eventPayload = {
    ...payload,
    timestamp: new Date().toISOString(),
  };
  try {
    if (options.staffOnly) {
      // Never leak internal notes/staff-only events to customer/vendor client sockets
      const roomSockets = ioInstance.sockets.adapter.rooms.get(
        `conversation:${conversationId}`
      );
      if (roomSockets) {
        for (const sid of roomSockets) {
          const clientSocket = ioInstance.sockets.sockets.get(sid);
          const principal = clientSocket?.data?.principal as
            | SocketPrincipal
            | undefined;
          if (
            principal &&
            (principal.kind === "admin" || principal.kind === "support_staff")
          ) {
            clientSocket?.emit(event, eventPayload);
          }
        }
      }
      return;
    }
    ioInstance.to(`conversation:${conversationId}`).emit(event, eventPayload);
  } catch {
    // Non-blocking realtime notification
  }
};

export const getSocketServer = (): SocketIOServer | null => ioInstance;

export const closeSocketServer = async (): Promise<void> => {
  if (!ioInstance) return;
  const active = ioInstance;
  ioInstance = null;
  await new Promise<void>((resolve) => {
    active.close(() => resolve());
  });
};

export const emitRealtimeEvent = ({
  event,
  payload = {},
  vendorId,
  vendorIds,
  adminId,
  clientId,
  staffId,
  staffIds,
  conversationId,
  includeAdmins = true,
  includeAllVendors = false,
  includeBloggers = false,
  includePublicWebsite = false,
  includeSupportStaff = false,
}: {
  event: RealtimeEventName;
  payload?: Record<string, unknown>;
  vendorId?: string | null;
  vendorIds?: string[];
  adminId?: string | null;
  clientId?: string | null;
  staffId?: string | null;
  staffIds?: string[];
  conversationId?: string | null;
  includeAdmins?: boolean;
  includeAllVendors?: boolean;
  includeBloggers?: boolean;
  includePublicWebsite?: boolean;
  includeSupportStaff?: boolean;
}): void => {
  if (!ioInstance) return;

  const eventPayload = {
    ...payload,
    timestamp: new Date().toISOString(),
  };

  try {
    if (includeAllVendors) {
      ioInstance.to("vendors").emit(event, eventPayload);
    } else {
      const targets = new Set<string>();
      if (vendorId) targets.add(vendorId);
      for (const id of vendorIds ?? []) {
        if (id) targets.add(id);
      }
      for (const targetVendorId of targets) {
        ioInstance
          .to(`vendor:${targetVendorId}`)
          .emit(event, { ...eventPayload, vendorId: targetVendorId });
      }
    }

    if (adminId) {
      ioInstance.to(`admin:${adminId}`).emit(event, { ...eventPayload, adminId });
    }
    if (clientId) {
      ioInstance.to(`client:${clientId}`).emit(event, { ...eventPayload, clientId });
    }
    if (includeSupportStaff) {
      ioInstance.to("support_staff").emit(event, eventPayload);
    } else {
      const staffTargets = new Set<string>();
      if (staffId) staffTargets.add(staffId);
      for (const id of staffIds ?? []) {
        if (id) staffTargets.add(id);
      }
      for (const targetStaffId of staffTargets) {
        ioInstance
          .to(`support_staff:${targetStaffId}`)
          .emit(event, { ...eventPayload, staffId: targetStaffId });
      }
    }
    if (conversationId) {
      ioInstance
        .to(`conversation:${conversationId}`)
        .emit(event, { ...eventPayload, conversationId });
    }
    if (includeAdmins) {
      ioInstance.to("admins").emit(event, eventPayload);
    }
    if (includeBloggers) {
      ioInstance.to("bloggers").emit(event, eventPayload);
    }
    if (includePublicWebsite) {
      ioInstance.to("public_website").emit(event, eventPayload);
    }
  } catch {
    // Non-blocking realtime notification; never fail business transactions
  }
};
