"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { FileSpreadsheet, ScrollText, Search } from "lucide-react";
import { KpiGridSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useAdminRealtimeRefresh } from "@/hooks/useAdminRealtimeRefresh";
import { formatDateTime, formatINR } from "@/lib/apiClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  fetchAuditLogsThunk,
  fetchProfitAnalyticsThunk,
} from "@/store/slices/reportsSlice";

function ReportsContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "audit" ? "audit" : "profits";

  const dispatch = useAppDispatch();
  const { profits, auditLogs, loading, error } = useAppSelector(
    (state) => state.reports
  );

  const [tab, setTab] = useState<"profits" | "audit">(initialTab);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");

  const loadData = useCallback(
    (silent = false) => {
      if (tab === "profits") {
        void dispatch(fetchProfitAnalyticsThunk({ search, silent }));
      } else {
        void dispatch(fetchAuditLogsThunk({ actorRole: roleFilter, search, silent }));
      }
    },
    [dispatch, tab, search, roleFilter]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useAdminRealtimeRefresh(
    [
      "topup:updated",
      "confirmation:updated",
      "withdrawal:updated",
      "client_payment:updated",
      "vendor:updated",
      "client:updated",
      "tier:updated",
    ],
    () => {
      loadData(true);
    }
  );

  return (
    <div className="space-y-5">
      {error && (
        <div className="glass-panel rounded-2xl border-rose-500/25 p-4 text-xs text-rose-800">
          {error}
        </div>
      )}

      <div className="glass-panel rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("profits")}
            className={`smooth-transition inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === "profits"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-white/70"
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Profit & Commission Analytics
          </button>
          <button
            type="button"
            onClick={() => setTab("audit")}
            className={`smooth-transition inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === "audit"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-white/70"
            }`}
          >
            <ScrollText className="h-3.5 w-3.5" />
            System Audit Trail
          </button>
        </div>

        <div className="flex items-center gap-2">
          {tab === "audit" && (
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-xl border border-slate-900/12 bg-white/80 px-3 py-2 text-xs text-slate-800"
            >
              <option value="all">All Roles</option>
              <option value="super_admin">SuperAdmin</option>
              <option value="vendor">Vendor</option>
              <option value="client">Client</option>
              <option value="system">System</option>
            </select>
          )}
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === "profits"
                  ? "Search withdrawal ID, client, UTR..."
                  : "Search action, actor, resource..."
              }
              className="w-full rounded-xl border border-slate-900/10 bg-white/75 py-2 pl-9 pr-3 text-xs text-slate-900"
            />
          </div>
        </div>
      </div>

      {loading && !profits && tab === "profits" ? (
        <>
          <KpiGridSkeleton count={4} />
          <TableSkeleton rows={6} cols={6} />
        </>
      ) : tab === "profits" ? (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="glass-panel rounded-2xl p-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Realized Admin Profit
              </span>
              <p className="mt-2 font-mono text-xl font-bold text-emerald-700">
                {formatINR(profits?.summary.totalRealizedProfit)}
              </p>
              <span className="text-[11px] text-slate-500">
                {profits?.summary.totalSettledCount ?? 0} settled withdrawals
              </span>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Pending Admin Profit
              </span>
              <p className="mt-2 font-mono text-xl font-bold text-amber-700">
                {formatINR(profits?.summary.totalPendingProfit)}
              </p>
              <span className="text-[11px] text-slate-500">
                {profits?.summary.totalPendingCount ?? 0} awaiting client confirm
              </span>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Settled Withdrawal Vol.
              </span>
              <p className="mt-2 font-mono text-xl font-bold text-slate-900">
                {formatINR(profits?.summary.totalSettledVolume)}
              </p>
              <span className="text-[11px] text-slate-500">
                Avg margin: {profits?.summary.avgProfitMargin ?? 0}%
              </span>
            </div>
            <div className="glass-panel rounded-2xl p-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Combined Commission Cut
              </span>
              <p className="mt-2 font-mono text-xl font-bold text-indigo-700">
                {formatINR(profits?.summary.totalCombinedCommission)}
              </p>
              <span className="text-[11px] text-slate-500">
                Net paid to clients:{" "}
                {formatINR(profits?.summary.totalNetPaidToClients)}
              </span>
            </div>
          </div>

          <div className="glass-panel rounded-2xl overflow-hidden">
            <div className="border-b border-slate-900/10 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">
                Itemized Profit & Settlement Ledger
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-900/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3 font-semibold">Withdrawal / UTR</th>
                    <th className="px-4 py-3 font-semibold">Client</th>
                    <th className="px-4 py-3 font-semibold">Requested</th>
                    <th className="px-4 py-3 font-semibold">Admin Profit</th>
                    <th className="px-4 py-3 font-semibold">Net Paid</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/6">
                  {(profits?.profitLedger || []).map((row) => (
                    <tr key={row.id} className="hover:bg-white/45">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-slate-900">
                          {row.withdrawalId}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          UTR: {row.transactionId}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          {row.client
                            ? `${row.client.firstName} ${row.client.lastName}`
                            : "--"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.client?.email}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 tabular-nums">
                        {formatINR(row.amount)}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-emerald-700 tabular-nums">
                        {formatINR(row.adminProfitAmount)} (
                        {row.adminCommissionPercentage}%)
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-800 tabular-nums">
                        {formatINR(row.netPaidAmount)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.status} />
                      </td>
                    </tr>
                  ))}
                  {(profits?.profitLedger || []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                        No settled or pending profit ledger entries found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : loading ? (
        <TableSkeleton rows={8} cols={5} />
      ) : (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-900/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3.5 font-semibold">Timestamp</th>
                  <th className="px-4 py-3.5 font-semibold">Action</th>
                  <th className="px-4 py-3.5 font-semibold">Actor</th>
                  <th className="px-4 py-3.5 font-semibold">Target</th>
                  <th className="px-4 py-3.5 font-semibold">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/6">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-white/45">
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {formatDateTime(log.timestamp || log.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                      {log.action}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">
                        {log.actorName || log.actorRole}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {log.actorEmail || log.actorRole}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {log.targetType} ·{" "}
                      <span className="font-mono text-[11px] text-slate-500">
                        {log.targetId.slice(0, 12)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={log.status || "SUCCESS"} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminReportsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={7} cols={5} />}>
      <ReportsContent />
    </Suspense>
  );
}
