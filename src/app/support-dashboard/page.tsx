"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Landmark,
  MessageSquare,
  RefreshCw,
  Ticket,
} from "lucide-react";
import { formatDateTime } from "@/lib/apiClient";
import { supportRequest } from "@/lib/supportClient";
import { supportSocket } from "@/lib/supportSocket";
import { useSupportAuth } from "@/components/support/SupportShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { SupportDashboardSummary } from "@/types/support";

export default function SupportDashboardOverviewPage() {
  const { staff } = useSupportAuth();
  const [summary, setSummary] = useState<SupportDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadSummary = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const data = await supportRequest<SupportDashboardSummary>(
        "/support/dashboard",
        { actor: "support_staff" }
      );
      setSummary(data);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadSummary();
    }, 0);
    return () => clearTimeout(t);
  }, [loadSummary]);

  useEffect(() => {
    return supportSocket.subscribe({
      actor: "support_staff",
      onEvent: (event) => {
        if (
          event.startsWith("support_ticket:") ||
          event === "new_message" ||
          event === "conversation_updated"
        ) {
          void loadSummary(false);
        }
      },
    });
  }, [loadSummary]);

  const stats = summary?.stats;

  const cards = [
    {
      label: "Open Tickets",
      value: stats?.openTickets ?? 0,
      icon: Ticket,
      tone: "text-[#132243]",
    },
    {
      label: "Assigned to Me",
      value: stats?.myAssignedCount ?? 0,
      icon: CheckCircle2,
      tone: "text-[#2477FB]",
    },
    {
      label: "Unread Chats",
      value: stats?.unreadChats ?? 0,
      icon: MessageSquare,
      tone: "text-[#2477FB]",
    },
    {
      label: "Financial Disputes",
      value: stats?.financialDisputes ?? 0,
      icon: Landmark,
      tone: "text-amber-700",
    },
    {
      label: "Overdue SLA",
      value: stats?.overdueTickets ?? 0,
      icon: AlertTriangle,
      tone: "text-rose-700",
    },
    {
      label: "Resolved Today",
      value: stats?.resolvedToday ?? 0,
      icon: Clock,
      tone: "text-emerald-700",
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#132243]/10 bg-white px-5 py-4">
        <div>
          <h2 className="text-sm font-bold text-[#132243]">
            Welcome back, {staff?.name}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {staff?.department?.name || "Support"} •{" "}
            <span className="font-mono font-semibold text-[#2477FB]">
              {staff?.staffCode}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadSummary(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-[#132243]/10 bg-white p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-500">
                  {card.label}
                </span>
                <Icon className="h-4 w-4 text-slate-400" />
              </div>
              <p className={`mt-2 text-2xl font-bold tabular-nums ${card.tone}`}>
                {loading ? "—" : card.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Work Queues */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#132243]/10 bg-white p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Priority Complaint Queue
            </h3>
            <Link
              href="/support-dashboard/tickets"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2477FB] hover:underline"
            >
              All Tickets <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="mt-3 divide-y divide-slate-100">
            {(summary?.recentTickets || []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                {loading ? "Loading..." : "No active complaints right now."}
              </p>
            ) : (
              summary?.recentTickets.map((t) => (
                <Link
                  key={t.id}
                  href={`/support-dashboard/tickets/${t.id}`}
                  className="flex items-center justify-between gap-3 py-3 hover:bg-[#76AFF7]/10 rounded-xl px-2 transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#2477FB]">
                        {t.ticketNumber}
                      </span>
                      <StatusBadge status={t.priority} />
                    </div>
                    <p className="mt-1 truncate text-xs font-medium text-[#132243]/90">
                      {t.title}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {t.requesterRole} • {formatDateTime(t.lastActivityAt)}
                    </p>
                  </div>
                  <StatusBadge status={t.status} />
                </Link>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-[#132243]/10 bg-white p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Active Live Chats
            </h3>
            <Link
              href="/support-dashboard/live-chat"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2477FB] hover:underline"
            >
              Open Workspace <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="mt-3 divide-y divide-slate-100">
            {(summary?.activeConversations || []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                {loading ? "Loading..." : "No active chat conversations."}
              </p>
            ) : (
              summary?.activeConversations.map((c) => {
                const name =
                  c.participantRole === "CUSTOMER"
                    ? `${c.client?.firstName || ""} ${c.client?.lastName || ""}`.trim()
                    : `${c.vendor?.firstName || ""} ${c.vendor?.lastName || ""}`.trim();
                return (
                  <Link
                    key={c.id}
                    href={`/support-dashboard/live-chat?conversationId=${c.id}`}
                    className="flex items-center justify-between gap-3 py-3 hover:bg-[#76AFF7]/10 rounded-xl px-2 transition"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#132243]">
                          {name || c.participantRole}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {c.participantRole}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-slate-500">
                        {c.lastMessagePreview || c.subject || c.conversationCode}
                      </p>
                    </div>
                    {c.unreadBySupport > 0 && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#2477FB] px-1.5 text-[10px] font-bold text-white">
                        {c.unreadBySupport}
                      </span>
                    )}
                  </Link>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
