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
  | "notification:unread_count";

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
