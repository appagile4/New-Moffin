import { io, type Socket } from "socket.io-client";
import { getSocketBaseUrl } from "@/config/api";

export type VendorRealtimeEventName =
  | "topup:updated"
  | "confirmation:updated"
  | "destination:updated"
  | "withdrawal:updated"
  | "client_payment:updated"
  | "wallet:updated"
  | "vendor:updated"
  | "tier:updated"
  | "queue:updated"
  | "notification:new"
  | "notification:unread_count"
  | "new_message"
  | "message_delivered"
  | "message_read"
  | "typing_indicator"
  | "conversation_updated"
  | "conversation_closed"
  | "conversation_reopened"
  | "support_ticket:created"
  | "support_ticket:updated"
  | "support_notification:new"
  | "financial_audit:updated";

export type VendorSocketStatus =
  | "disconnected"
  | "connecting"
  | "connected";

const TRACKED_EVENTS: readonly VendorRealtimeEventName[] = [
  "topup:updated",
  "confirmation:updated",
  "destination:updated",
  "withdrawal:updated",
  "client_payment:updated",
  "wallet:updated",
  "vendor:updated",
  "tier:updated",
  "queue:updated",
  "notification:new",
  "notification:unread_count",
  "new_message",
  "message_delivered",
  "message_read",
  "typing_indicator",
  "conversation_updated",
  "conversation_closed",
  "conversation_reopened",
  "support_ticket:created",
  "support_ticket:updated",
  "support_notification:new",
  "financial_audit:updated",
];

type EventSubscriber = (event: string, payload: unknown) => void;
type StatusSubscriber = (status: VendorSocketStatus) => void;

const getSocketServerOrigin = (): string => getSocketBaseUrl();

let socket: Socket | null = null;
let activeToken: string | null = null;
let hasConnectedOnce = false;
let currentStatus: VendorSocketStatus = "disconnected";
let topUpsIncludeAllCountries = false;

export const setTopUpsIncludeAllCountriesPref = (value: boolean): void => {
  topUpsIncludeAllCountries = value;
};

export const getTopUpsIncludeAllCountriesPref = (): boolean =>
  topUpsIncludeAllCountries;

const statusSubscribers = new Set<StatusSubscriber>();
const eventSubscribers = new Set<{
  events: Set<string> | "all";
  cb: EventSubscriber;
}>();

const notifyStatus = (next: VendorSocketStatus): void => {
  if (currentStatus === next) return;
  currentStatus = next;
  for (const sub of statusSubscribers) {
    sub(next);
  }
};

const emitLocalEvent = (event: string, payload: unknown): void => {
  for (const sub of eventSubscribers) {
    if (
      sub.events === "all" ||
      sub.events.has(event) ||
      event === "socket:reconnected"
    ) {
      sub.cb(event, payload);
    }
  }
};

export const disconnectVendorSocket = (): void => {
  activeToken = null;
  hasConnectedOnce = false;
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  notifyStatus("disconnected");
};

export const connectVendorSocket = (token: string): Socket | null => {
  const cleanToken = token.trim();
  if (!cleanToken) {
    disconnectVendorSocket();
    return null;
  }

  if (socket && activeToken === cleanToken) {
    if (!socket.connected) {
      notifyStatus("connecting");
      socket.connect();
    }
    return socket;
  }

  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }

  activeToken = cleanToken;
  hasConnectedOnce = false;
  notifyStatus("connecting");

  const instance = io(getSocketServerOrigin(), {
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionDelay: 700,
    reconnectionDelayMax: 5000,
    timeout: 15000,
    auth: {
      token: cleanToken,
    },
  });

  instance.on("connect", () => {
    const isReconnect = hasConnectedOnce;
    hasConnectedOnce = true;
    notifyStatus("connected");
    if (isReconnect) {
      emitLocalEvent("socket:reconnected", {});
    }
  });

  instance.on("disconnect", () => {
    notifyStatus("disconnected");
  });

  instance.on("connect_error", () => {
    notifyStatus("connecting");
  });

  for (const evt of TRACKED_EVENTS) {
    instance.on(evt, (payload: unknown) => {
      emitLocalEvent(evt, payload);
    });
  }

  socket = instance;
  return instance;
};

export const reconnectVendorSocketIfNeeded = (token: string | null): void => {
  if (!token?.trim()) {
    disconnectVendorSocket();
    return;
  }
  if (!socket || !socket.connected || activeToken !== token.trim()) {
    connectVendorSocket(token);
  }
};

export const getVendorSocketStatus = (): VendorSocketStatus => currentStatus;

export const subscribeVendorSocketStatus = (
  cb: StatusSubscriber
): (() => void) => {
  statusSubscribers.add(cb);
  return () => {
    statusSubscribers.delete(cb);
  };
};

export const subscribeVendorRealtime = (
  events: readonly VendorRealtimeEventName[] | "all",
  cb: EventSubscriber
): (() => void) => {
  const entry = {
    events: events === "all" ? ("all" as const) : new Set<string>(events),
    cb,
  };
  eventSubscribers.add(entry);
  return () => {
    eventSubscribers.delete(entry);
  };
};

export const joinSupportConversationSocket = (conversationId: string): void => {
  if (!conversationId || !socket?.connected) return;
  socket.emit("join_conversation", { conversationId });
};

export const leaveSupportConversationSocket = (conversationId: string): void => {
  if (!conversationId || !socket?.connected) return;
  socket.emit("leave_conversation", { conversationId });
};

export const sendSupportMessageSocket = (payload: {
  conversationId: string;
  body: string;
  clientMessageId: string;
}): Promise<{ ok: boolean; error?: string; message?: unknown }> =>
  new Promise((resolve) => {
    if (!socket?.connected) {
      resolve({ ok: false, error: "Socket not connected" });
      return;
    }
    socket.emit(
      "send_message",
      payload,
      (ack?: { ok?: boolean; error?: string; message?: unknown }) => {
        resolve({
          ok: Boolean(ack?.ok),
          error: ack?.error,
          message: ack?.message,
        });
      }
    );
  });

export const emitSupportTypingSocket = (
  conversationId: string,
  isTyping: boolean
): void => {
  if (!conversationId || !socket?.connected) return;
  socket.emit(isTyping ? "typing_start" : "typing_stop", { conversationId });
};

export const emitSupportReadSocket = (conversationId: string): void => {
  if (!conversationId || !socket?.connected) return;
  socket.emit("message_read", { conversationId });
};
