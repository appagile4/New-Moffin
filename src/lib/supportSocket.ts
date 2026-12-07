"use client";

import { io, type Socket } from "socket.io-client";
import { SOCKET_BASE_URL } from "@/lib/apiConfig";
import {
  getRequesterSupportToken,
  getSupportStaffToken,
} from "@/lib/supportClient";
import { getAccessToken } from "@/lib/apiClient";
import type { SupportActorMode } from "@/types/support";

export interface SupportSocketSubscription {
  actor: SupportActorMode;
  onEvent: (event: string, payload: unknown) => void;
  onStatus?: (status: "connecting" | "connected" | "disconnected") => void;
}

class SupportSocketManager {
  private socket: Socket | null = null;
  private activeActor: SupportActorMode | null = null;
  private activeToken: string | null = null;
  private listeners = new Set<(event: string, payload: unknown) => void>();
  private statusListeners = new Set<
    (status: "connecting" | "connected" | "disconnected") => void
  >();
  private joinedConversations = new Set<string>();
  private currentStatus: "connecting" | "connected" | "disconnected" =
    "disconnected";

  private pickToken(actor: SupportActorMode): string | null {
    if (actor === "admin") return getAccessToken();
    if (actor === "vendor" || actor === "client") return getRequesterSupportToken();
    return getSupportStaffToken();
  }

  private broadcastStatus(status: "connecting" | "connected" | "disconnected") {
    this.currentStatus = status;
    this.statusListeners.forEach((cb) => cb(status));
  }

  connect(actor: SupportActorMode): Socket | null {
    const token = this.pickToken(actor);
    if (
      this.socket &&
      this.activeActor === actor &&
      this.activeToken === token &&
      this.socket.connected
    ) {
      return this.socket;
    }

    if (
      this.socket &&
      (this.activeActor !== actor || this.activeToken !== token)
    ) {
      this.socket.disconnect();
      this.socket = null;
    }

    if (!this.socket) {
      this.activeActor = actor;
      this.activeToken = token;
      this.broadcastStatus("connecting");

      const sock = io(SOCKET_BASE_URL, {
        transports: ["websocket", "polling"],
        withCredentials: true,
        auth: token ? { token } : undefined,
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1200,
        reconnectionDelayMax: 8000,
      });

      const events = [
        "new_message",
        "message_delivered",
        "message_read",
        "typing_indicator",
        "conversation_updated",
        "conversation_assigned",
        "conversation_closed",
        "conversation_reopened",
        "support_ticket:created",
        "support_ticket:updated",
        "support_ticket:escalated",
        "support_notification:new",
        "support_presence:updated",
        "support_staff:permissions_updated",
        "support_staff:status_updated",
        "financial_audit:updated",
      ];

      sock.on("connect", () => {
        this.broadcastStatus("connected");
        this.joinedConversations.forEach((convId) => {
          sock.emit("join_conversation", { conversationId: convId });
        });
      });

      sock.on("disconnect", () => {
        this.broadcastStatus("disconnected");
      });

      sock.on("connect_error", () => {
        this.broadcastStatus("disconnected");
      });

      for (const evt of events) {
        sock.on(evt, (payload: unknown) => {
          this.listeners.forEach((cb) => cb(evt, payload));
        });
      }

      this.socket = sock;
    }

    return this.socket;
  }

  subscribe(sub: SupportSocketSubscription): () => void {
    this.listeners.add(sub.onEvent);
    if (sub.onStatus) {
      this.statusListeners.add(sub.onStatus);
      sub.onStatus(this.currentStatus);
    }
    this.connect(sub.actor);
    return () => {
      this.listeners.delete(sub.onEvent);
      if (sub.onStatus) this.statusListeners.delete(sub.onStatus);
    };
  }

  joinConversation(conversationId: string, actor: SupportActorMode = "support_staff") {
    if (!conversationId) return;
    this.joinedConversations.add(conversationId);
    const sock = this.connect(actor);
    sock?.emit("join_conversation", { conversationId });
  }

  leaveConversation(conversationId: string) {
    if (!conversationId) return;
    this.joinedConversations.delete(conversationId);
    this.socket?.emit("leave_conversation", { conversationId });
  }

  sendMessageAck(
    payload: {
      conversationId: string;
      body: string;
      clientMessageId: string;
      replyToMessageId?: string;
      isInternal?: boolean;
    },
    actor: SupportActorMode = "support_staff"
  ): Promise<{ ok: boolean; error?: string; message?: unknown }> {
    return new Promise((resolve) => {
      const sock = this.connect(actor);
      if (!sock || !sock.connected) {
        resolve({ ok: false, error: "Socket disconnected" });
        return;
      }
      sock.emit("send_message", payload, (ack?: { ok?: boolean; error?: string; message?: unknown }) => {
        resolve({
          ok: Boolean(ack?.ok),
          error: ack?.error,
          message: ack?.message,
        });
      });
    });
  }

  emitTyping(conversationId: string, isTyping: boolean) {
    if (!this.socket?.connected || !conversationId) return;
    this.socket.emit(isTyping ? "typing_start" : "typing_stop", { conversationId });
  }

  emitRead(conversationId: string) {
    if (!this.socket?.connected || !conversationId) return;
    this.socket.emit("message_read", { conversationId });
  }

  disconnect() {
    this.joinedConversations.clear();
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.broadcastStatus("disconnected");
  }
}

export const supportSocket = new SupportSocketManager();
