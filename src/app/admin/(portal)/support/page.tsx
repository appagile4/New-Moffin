"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Landmark,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Ticket,
  UserPlus,
  Users,
} from "lucide-react";
import { formatDateTime } from "@/lib/apiClient";
import { supportRequest } from "@/lib/supportClient";
import { supportSocket } from "@/lib/supportSocket";

interface AdminControlOverview {
  metrics: {
    totalComplaints: number;
    activeComplaints: number;
    unassignedTickets: number;
    activeSupportChats: number;
    criticalIssues: number;
    financialDisputes: number;
    pendingVendorPayments: number;
    pendingPaymentConfirmations: number;
    escalatedTickets: number;
    resolvedComplaints: number;
  };
  recentEscalations: Array<{
    id: string;
    level: number;
    reason: string;
    createdAt: string;
    ticket: { id: string; ticketNumber: string; title: string; priority: string };
    fromStaff?: { name: string; staffCode: string } | null;
    toStaff?: { name: string; staffCode: string } | null;
  }>;
  onlineStaff: Array<{
    id: string;
    staffCode: string;
    name: string;
    availabilityStatus: string;
    department?: { name: string } | null;
  }>;
  recentAuditLogs: Array<{
    id: string;
    action: string;
    actor: string;
    actorRole: string;
    createdAt: string;
  }>;
}

export default function AdminSupportOverviewPage() {
  const [data, setData] = useState<AdminControlOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadOverview = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const res = await supportRequest<AdminControlOverview>(
        "/admin/support/overview",
        { actor: "admin" }
      );
      setData(res);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadOverview();
    }, 0);
    return () => clearTimeout(t);
  }, [loadOverview]);

  useEffect(() => {
    return supportSocket.subscribe({
      actor: "admin",
      onEvent: (event) => {
        if (
          event.startsWith("support_ticket:") ||
          event === "support_presence:updated" ||
          event === "financial_audit:updated" ||
          event === "conversation_updated"
        ) {
          void loadOverview(false);
        }
      },
    });
  }, [loadOverview]);

  const m = data?.metrics;

  const statCards = [
    { label: "Total Complaints", value: m?.totalComplaints ?? 0, icon: Ticket, color: "text-[#132243]" },
    { label: "Active Open Queue", value: m?.activeComplaints ?? 0, icon: AlertTriangle, color: "text-[#2477FB]" },
    { label: "Unassigned Tickets", value: m?.unassignedTickets ?? 0, icon: Users, color: "text-amber-700" },
    { label: "Active Support Chats", value: m?.activeSupportChats ?? 0, icon: MessageSquare, color: "text-[#2477FB]" },
    { label: "Critical / Urgent", value: m?.criticalIssues ?? 0, icon: ShieldAlert, color: "text-rose-700" },
    { label: "Financial Disputes", value: m?.financialDisputes ?? 0, icon: Landmark, color: "text-amber-800" },
    { label: "Pending Vendor Payouts", value: m?.pendingVendorPayments ?? 0, icon: Landmark, color: "text-[#132243]/90" },
    { label: "Resolved Total", value: m?.resolvedComplaints ?? 0, icon: CheckCircle2, color: "text-emerald-700" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#132243]/10 bg-white px-5 py-4">
        <div>
          <h2 className="text-sm font-bold text-[#132243]">
            Super Admin Support Control Center
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Global oversight over support staff RBAC, escalations, live chats, and financial reconciliation.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadOverview(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Sync
          </button>
          <Link
            href="/admin/support/staff/create"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D3566]"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Add Support Staff
          </Link>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {statCards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="rounded-2xl border border-[#132243]/10 bg-white p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-500">
                  {c.label}
                </span>
                <Icon className="h-4 w-4 text-slate-400" />
              </div>
              <p className={`mt-2 text-2xl font-bold tabular-nums ${c.color}`}>
                {loading ? "—" : c.value}
              </p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Recent Escalations */}
        <section className="rounded-2xl border border-[#132243]/10 bg-white p-5 lg:col-span-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Recent Escalations ({data?.recentEscalations.length ?? 0})
            </h3>
            <Link
              href="/admin/support/tickets"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2477FB] hover:underline"
            >
              All Tickets <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="mt-3 space-y-2.5">
            {(data?.recentEscalations || []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                No escalations logged.
              </p>
            ) : (
              data?.recentEscalations.map((esc) => (
                <Link
                  key={esc.id}
                  href={`/admin/support/tickets/${esc.ticket.id}`}
                  className="block rounded-xl border border-rose-100 bg-rose-50/40 p-3 hover:bg-rose-50/80 transition text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-rose-800">
                      {esc.ticket.ticketNumber} (Level {esc.level})
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {formatDateTime(esc.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 font-semibold text-[#132243]">{esc.ticket.title}</p>
                  <p className="mt-0.5 text-slate-600">{esc.reason}</p>
                </Link>
              ))
            )}
          </div>
        </section>

        {/* Online Support Staff + Recent Audit Events */}
        <div className="space-y-4 lg:col-span-6">
          <section className="rounded-2xl border border-[#132243]/10 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Online Support Agents ({data?.onlineStaff.length ?? 0})
              </h3>
              <Link
                href="/admin/support/staff"
                className="text-xs font-semibold text-[#2477FB] hover:underline"
              >
                Manage Team →
              </Link>
            </div>
            <div className="mt-3 space-y-2">
              {(data?.onlineStaff || []).length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  No support agents currently online.
                </p>
              ) : (
                data?.onlineStaff.map((s) => (
                  <Link
                    key={s.id}
                    href={`/admin/support/staff/${s.id}`}
                    className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs hover:bg-[#76AFF7]/10"
                  >
                    <div>
                      <span className="font-semibold text-[#132243]">{s.name}</span>{" "}
                      <span className="font-mono text-[11px] text-slate-400">
                        ({s.staffCode})
                      </span>
                      <p className="text-[11px] text-slate-500">
                        {s.department?.name || "General Support"}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      {s.availabilityStatus}
                    </span>
                  </Link>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-[#132243]/10 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Recent Support RBAC &amp; Audit Events
              </h3>
            </div>
            <div className="mt-3 space-y-1.5 text-xs">
              {(data?.recentAuditLogs || []).map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-[#132243]/[0.025] px-3 py-2"
                >
                  <span className="font-mono font-semibold text-[#132243]/90">
                    {a.action}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {a.actorRole} • {formatDateTime(a.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
