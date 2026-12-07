"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { formatDateTime } from "@/lib/apiClient";
import { supportRequest } from "@/lib/supportClient";
import { supportSocket } from "@/lib/supportSocket";
import type { SupportNotificationRecord } from "@/types/support";

export default function SupportNotificationsPage() {
  const [notifications, setNotifications] = useState<SupportNotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadList = useCallback(async () => {
    try {
      const data = await supportRequest<{
        notifications: SupportNotificationRecord[];
        unreadCount: number;
      }>("/support/notifications?limit=50", { actor: "support_staff" });
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    return supportSocket.subscribe({
      actor: "support_staff",
      onEvent: (event) => {
        if (event === "support_notification:new") {
          void loadList();
        }
      },
    });
  }, [loadList]);

  const markRead = async (id: string) => {
    await supportRequest(`/support/notifications/${id}/read`, {
      actor: "support_staff",
      method: "PATCH",
    });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
  };

  const markAllRead = async () => {
    await supportRequest("/support/notifications/read-all", {
      actor: "support_staff",
      method: "PATCH",
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-[#132243]/10 bg-white px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Bell className="h-4 w-4 text-[#2477FB]" />
          <h2 className="text-sm font-bold text-[#132243]">
            Support Alerts ({unreadCount} unread)
          </h2>
        </div>

        <button
          type="button"
          disabled={unreadCount === 0}
          onClick={() => void markAllRead()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#76AFF7]/10 disabled:opacity-40"
        >
          <CheckCheck className="h-3.5 w-3.5" />
          Mark All Read
        </button>
      </div>

      <div className="rounded-2xl border border-[#132243]/10 bg-white divide-y divide-slate-100">
        {loading ? (
          <p className="p-8 text-center text-xs text-slate-400">Loading alerts...</p>
        ) : notifications.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-400">
            No notifications recorded yet.
          </p>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`flex flex-wrap items-center justify-between gap-3 px-5 py-4 ${
                n.isRead ? "opacity-75" : "bg-[#76AFF7]/12"
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {!n.isRead && (
                    <span className="h-2 w-2 rounded-full bg-[#2477FB]" />
                  )}
                  <p className="text-xs font-bold text-[#132243]">{n.title}</p>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-500">
                    {n.category}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {formatDateTime(n.createdAt)}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {n.ticketId && (
                  <Link
                    href={`/support-dashboard/tickets/${n.ticketId}`}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
                  >
                    Open Ticket
                  </Link>
                )}
                {n.conversationId && (
                  <Link
                    href={`/support-dashboard/live-chat?conversationId=${n.conversationId}`}
                    className="rounded-lg bg-[#132243] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D3566]"
                  >
                    Open Chat
                  </Link>
                )}
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => void markRead(n.id)}
                    className="text-[11px] font-semibold text-[#2477FB] hover:underline"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
