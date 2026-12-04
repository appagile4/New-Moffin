import type { Server as HttpServer } from "node:http";
import jwt from "jsonwebtoken";
import { Server as SocketIOServer, type Socket } from "socket.io";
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
  | "broadcast:updated";

export type SocketPrincipal =
  | {
      kind: "admin";
      id: string;
      role: "admin" | "super_admin";
      email?: string;
    }
  | {
      kind: "vendor";
      id: string;
      role: "vendor";
      email: string;
    }
  | {
      kind: "client";
      id: string;
      role: "client";
      email: string;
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

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_ORIGINS = new Set(
  [
    process.env.ADMIN_WEB_URL,
    process.env.CLIENT_URL,
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:3001",
    "http://127.0.0.1:3001",
  ].filter((v): v is string => Boolean(v && v.trim()))
);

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
      };
    }

    if (decoded.role === "client" && decoded.id && UUID_REGEX.test(decoded.id.trim())) {
      const client = await prisma.clientAccount.findUnique({
        where: { id: decoded.id },
        select: { id: true, email: true, status: true, isActive: true, isBlocked: true },
      });
      if (!client || client.isBlocked || !client.isActive || client.status !== "active") {
        throw new Error("Client account not found or inactive");
      }
      return {
        kind: "client",
        id: client.id,
        role: "client",
        email: client.email,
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
        if (
          !origin ||
          ALLOWED_ORIGINS.has(origin) ||
          env.nodeEnv !== "production"
        ) {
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
  });

  ioInstance = io;
  return io;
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
  includeAdmins = true,
  includeAllVendors = false,
  includeBloggers = false,
  includePublicWebsite = false,
}: {
  event: RealtimeEventName;
  payload?: Record<string, unknown>;
  vendorId?: string | null;
  vendorIds?: string[];
  adminId?: string | null;
  clientId?: string | null;
  includeAdmins?: boolean;
  includeAllVendors?: boolean;
  includeBloggers?: boolean;
  includePublicWebsite?: boolean;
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
