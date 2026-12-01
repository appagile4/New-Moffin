"use client";

import { io, type Socket } from "socket.io-client";
import { getAccessToken } from "@/lib/apiClient";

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
  | "website:blogger_updated";

export type SocketConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected";

const ALL_EVENTS: readonly RealtimeEventName[] = [
  "topup:updated",
  "confirmation:updated",
  "destination:updated",
  "withdrawal:updated",
  "client_payment:updated",
  "wallet:updated",
  "vendor:updated",
  "tier:updated",
  "queue:updated",
  "client:updated",
  "website:inquiry_updated",
  "website:settings_updated",
  "website:blog_updated",
  "website:review_updated",
  "website:blogger_updated",
];

type EventSubscriber = (event: string, payload: unknown) => void;
type StatusSubscriber = (status: SocketConnectionStatus) => void;

const getSocketBaseUrl = (): string => {
  const apiUrl = (
    process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:5005/api"
  )
    .trim()
    .replace(/\/+$/, "");
  return apiUrl.replace(/\/api$/, "");
};

let socket: Socket | null = null;
let currentStatus: SocketConnectionStatus = "disconnected";
let hasConnectedOnce = false;

const statusSubscribers = new Set<StatusSubscriber>();
const eventSubscribers = new Set<{
  events: Set<string> | "all";
  cb: EventSubscriber;
}>();

const notifyStatus = (next: SocketConnectionStatus): void => {
  if (currentStatus === next) return;
  currentStatus = next;
  for (const sub of statusSubscribers) {
    sub(next);
  }
};

const dispatchEventToSubscribers = (event: string, payload: unknown): void => {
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

export const connectAdminSocket = (): Socket => {
  if (socket) {
    if (!socket.connected) {
      notifyStatus("connecting");
      socket.connect();
    }
    return socket;
  }

  notifyStatus("connecting");
  const instance = io(getSocketBaseUrl(), {
    withCredentials: true,
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionDelay: 600,
    reconnectionDelayMax: 4000,
    timeout: 15000,
    auth: (cb) => {
      const token = getAccessToken();
      cb(token ? { token } : {});
    },
  });

  instance.on("connect", () => {
    const isReconnect = hasConnectedOnce;
    hasConnectedOnce = true;
    notifyStatus("connected");
    if (isReconnect) {
      dispatchEventToSubscribers("socket:reconnected", {});
    }
  });

  instance.on("disconnect", () => {
    notifyStatus("disconnected");
  });

  instance.on("connect_error", () => {
    notifyStatus("connecting");
  });

  for (const evt of ALL_EVENTS) {
    instance.on(evt, (payload: unknown) => {
      dispatchEventToSubscribers(evt, payload);
    });
  }

  socket = instance;
  return instance;
};

export const disconnectAdminSocket = (): void => {
  hasConnectedOnce = false;
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  notifyStatus("disconnected");
};

export const getAdminSocketStatus = (): SocketConnectionStatus => currentStatus;

export const subscribeAdminSocketStatus = (
  cb: StatusSubscriber
): (() => void) => {
  statusSubscribers.add(cb);
  return () => {
    statusSubscribers.delete(cb);
  };
};

export const subscribeAdminRealtime = (
  events: readonly RealtimeEventName[] | "all",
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
