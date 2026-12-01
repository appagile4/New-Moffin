"use client";

import Link from "next/link";
import { useEffect } from "react";
import {
  Activity,
  ArrowUpRight,
  BadgeIndianRupee,
  RefreshCw,
  ShieldAlert,
  Store,
  Users,
  Wallet,
} from "lucide-react";
import { VolumeAreaChart } from "@/components/charts/VolumeAreaChart";
import { DashboardSkeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useAdminRealtimeRefresh } from "@/hooks/useAdminRealtimeRefresh";
import { formatCompactINR, formatDateTime, formatINR } from "@/lib/apiClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchDashboardSummaryThunk } from "@/store/slices/dashboardSlice";

export default function AdminDashboardPage() {
  const dispatch = useAppDispatch();
  const { summary, loading, error, lastUpdatedAt } = useAppSelector(
    (state) => state.dashboard
  );

  useEffect(() => {
    void dispatch(fetchDashboardSummaryThunk());
  }, [dispatch]);

  useAdminRealtimeRefresh(
    [
      "topup:updated",
      "confirmation:updated",
      "withdrawal:updated",
      "client_payment:updated",
      "vendor:updated",
      "client:updated",
      "wallet:updated",
      "tier:updated",
    ],
    () => {
      void dispatch(fetchDashboardSummaryThunk({ silent: true }));
    }
  );

  if (loading && !summary) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="glass-panel rounded-2xl border-rose-500/25 px-5 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Header Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-medium text-slate-600">
          Live operational snapshot across{" "}
          <span className="font-semibold text-slate-900">
            {summary?.vendors.total ?? 0} vendors
          </span>
          ,{" "}
          <span className="font-semibold text-slate-900">
            {summary?.clients.total ?? 0} clients
          </span>
          , and{" "}
          <span className="font-semibold text-slate-900">
            {summary?.platform.activeTiers ?? 0} tier levels
          </span>
          .
        </div>
        <div className="flex items-center gap-3">
          {lastUpdatedAt && (
            <span className="hidden sm:inline text-xs text-slate-500">
              Updated {formatDateTime(lastUpdatedAt)}
            </span>
          )}
          <button
            type="button"
            onClick={() => void dispatch(fetchDashboardSummaryThunk())}
            disabled={loading}
            className="glass-panel smooth-transition inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh Data
          </button>
        </div>
      </div>

      {/* 4 Primary KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Settled Order Volume
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-700">
              <Activity className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatCompactINR(summary?.transactions.requestedVolume)}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            {summary?.transactions.approved ?? 0} approved /{" "}
            {summary?.transactions.total ?? 0} total orders
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Realized Admin Profit
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-700">
              <BadgeIndianRupee className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatINR(summary?.profits.realizedProfit)}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            Pending: {formatINR(summary?.profits.pendingProfit)} · Vendors Comm:{" "}
            {formatCompactINR(summary?.vendorWallets.totalCommissionEarned)}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Vendor Float & KYC
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/12 text-teal-700">
              <Store className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatCompactINR(summary?.vendorWallets.totalBalance)}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            {summary?.vendors.approved ?? 0} approved ·{" "}
            <span className="font-semibold text-amber-700">
              {summary?.vendors.pending ?? 0} pending KYC
            </span>
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Client Balances
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/12 text-sky-700">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatINR(summary?.clients.totalBalance)}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
            {summary?.clients.active ?? 0} active · {summary?.clients.blocked ?? 0}{" "}
            blocked clients
          </p>
        </div>
      </div>

      {/* Main Analytics Chart + Pending Action Queue */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="glass-panel rounded-2xl p-5 sm:p-6 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                14-Day Platform Liquidity & Settlement Flow
              </h2>
              <p className="text-xs text-slate-500">
                Computed directly from PostgreSQL Client Transactions & Approved
                Vendor Top-Ups
              </p>
            </div>
            <Link
              href="/admin/reports"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900"
            >
              Profit Reports
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <VolumeAreaChart data={summary?.timeline || []} />
        </div>

        <div className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Action Required Queues
              </h2>
              <ShieldAlert className="h-4 w-4 text-amber-600" />
            </div>

            <div className="space-y-2.5">
              {[
                {
                  label: "Vendor KYC Applications",
                  count: summary?.vendors.pending ?? 0,
                  href: "/admin/vendors?status=pending",
                },
                {
                  label: "Top-Up Requests Awaiting Dest.",
                  count: summary?.topUps.pendingAdminResponse ?? 0,
                  href: "/admin/payments?tab=topups",
                },
                {
                  label: "Top-Up Proofs to Verify",
                  count: summary?.confirmations.pendingVerification ?? 0,
                  href: "/admin/payments?tab=confirmations",
                },
                {
                  label: "Client Withdrawal Payouts",
                  count: summary?.withdrawals.clientPending ?? 0,
                  href: "/admin/payments?tab=client-withdrawals",
                },
                {
                  label: "Vendor Commission Withdrawals",
                  count: summary?.withdrawals.vendorPending ?? 0,
                  href: "/admin/payments?tab=vendor-withdrawals",
                },
              ].map((q) => (
                <Link
                  key={q.label}
                  href={q.href}
                  className="glass-subtle smooth-transition flex items-center justify-between rounded-xl px-3.5 py-2.5 hover:bg-white"
                >
                  <span className="text-xs font-medium text-slate-700">
                    {q.label}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${
                      q.count > 0
                        ? "bg-amber-500/15 text-amber-800"
                        : "bg-slate-900/6 text-slate-600"
                    }`}
                  >
                    {q.count}
                  </span>
                </Link>
              ))}
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-slate-900/8 bg-white/50 p-3.5 text-xs">
            <div className="flex items-center justify-between text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Wallet className="h-3.5 w-3.5 text-indigo-600" />
                Active FCFS Queue Vendors
              </span>
              <span className="font-mono font-bold text-slate-900">
                {summary?.platform.activeFcfsQueueSize ?? 0}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Data Feeds: Recent Orders + Recent Vendors + Live Audit Feed */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="glass-panel rounded-2xl p-5 xl:col-span-2 overflow-hidden">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Recent Client Orders & Allocations
            </h2>
            <Link
              href="/admin/orders"
              className="text-xs font-semibold text-indigo-700 hover:underline"
            >
              View all orders
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-900/10 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="pb-2.5 pr-3 font-semibold">Txn ID</th>
                  <th className="pb-2.5 pr-3 font-semibold">Client</th>
                  <th className="pb-2.5 pr-3 font-semibold">Vendor</th>
                  <th className="pb-2.5 pr-3 font-semibold">Amount</th>
                  <th className="pb-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/6">
                {(summary?.recentOrders || []).map((tx) => (
                  <tr key={tx.id} className="hover:bg-white/40">
                    <td className="py-3 pr-3 font-mono font-medium text-slate-800">
                      {tx.transactionId}
                    </td>
                    <td className="py-3 pr-3 text-slate-700">
                      {tx.client
                        ? `${tx.client.firstName} ${tx.client.lastName}`
                        : "--"}
                    </td>
                    <td className="py-3 pr-3 text-slate-700">
                      {tx.vendor
                        ? `${tx.vendor.firstName} ${tx.vendor.lastName}`
                        : "Unassigned"}
                    </td>
                    <td className="py-3 pr-3 font-mono font-semibold text-slate-900 tabular-nums">
                      {formatINR(tx.requestedAmount)}
                    </td>
                    <td className="py-3">
                      <StatusBadge status={tx.status} />
                    </td>
                  </tr>
                ))}
                {(summary?.recentOrders || []).length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      No client orders found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Latest Audit Events
              </h2>
              <Link
                href="/admin/reports?tab=audit"
                className="text-xs font-semibold text-indigo-700 hover:underline"
              >
                Full trail
              </Link>
            </div>
            <div className="space-y-3">
              {(summary?.recentAuditLogs || []).slice(0, 6).map((log) => (
                <div
                  key={log.id}
                  className="glass-subtle rounded-xl px-3 py-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[11px] font-semibold text-slate-900">
                      {log.action}
                    </span>
                    <StatusBadge status={log.status || "SUCCESS"} />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="truncate">
                      {log.actorName || log.actorRole} · {log.targetType}
                    </span>
                    <span className="shrink-0">
                      {formatDateTime(log.timestamp)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
