"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Ban,
  CheckCircle2,
  Eye,
  Loader2,
  Search,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import {
  DetailDrawerSkeleton,
  KpiGridSkeleton,
  TableSkeleton,
} from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToastBanner } from "@/components/ui/ToastBanner";
import { useAdminRealtimeRefresh } from "@/hooks/useAdminRealtimeRefresh";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { formatDateTime, formatINR } from "@/lib/apiClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  clearSelectedClient,
  fetchClientDetailThunk,
  fetchClientsThunk,
  fetchClientStatsThunk,
  updateClientStatusThunk,
} from "@/store/slices/usersSlice";

const STATUS_FILTERS = [
  { key: "all", label: "All Clients" },
  { key: "active", label: "Active" },
  { key: "inactive", label: "Inactive" },
  { key: "blocked", label: "Blocked" },
  { key: "verified", label: "Verified" },
];

export default function AdminUsersPage() {
  const dispatch = useAppDispatch();
  const {
    stats,
    clients,
    selectedClientDetail,
    pagination,
    loading,
    refreshing,
    detailLoading,
    pendingClientActions,
    error,
  } = useAppSelector((state) => state.users);

  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    const promise = dispatch(fetchClientStatsThunk());
    return () => {
      promise.abort();
    };
  }, [dispatch]);

  useEffect(() => {
    const promise = dispatch(
      fetchClientsThunk({ status, search: debouncedSearch, page, limit: 15 })
    );
    return () => {
      promise.abort();
    };
  }, [dispatch, status, debouncedSearch, page]);

  const activeClientId = selectedClientDetail?.client?.id;
  const handleRealtimeRefresh = useCallback(() => {
    void dispatch(fetchClientStatsThunk({ force: true }));
    void dispatch(
      fetchClientsThunk({
        status,
        search: debouncedSearch,
        page,
        limit: 15,
        silent: true,
      })
    );
    if (activeClientId) {
      void dispatch(
        fetchClientDetailThunk({
          clientId: activeClientId,
          silent: true,
        })
      );
    }
  }, [dispatch, status, debouncedSearch, page, activeClientId]);

  useAdminRealtimeRefresh(
    ["client:updated", "client_payment:updated", "withdrawal:updated"],
    handleRealtimeRefresh
  );

  const activeToast = toast ?? (error ? { tone: "error" as const, message: error } : null);

  const handleStatusChange = async (
    clientId: string,
    next: { status?: "active" | "inactive" | "blocked"; isVerified?: boolean }
  ) => {
    const res = await dispatch(
      updateClientStatusThunk({
        clientId,
        ...next,
        reason: "Updated via SuperAdmin Console",
      })
    );
    if (updateClientStatusThunk.fulfilled.match(res)) {
      setToast({ tone: "success", message: "Client account updated successfully." });
      void dispatch(fetchClientStatsThunk({ force: true }));
    }
  };

  return (
    <div className="space-y-5">
      {activeToast && (
        <ToastBanner
          tone={activeToast.tone}
          message={activeToast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* Client Stats Strip */}
      {!stats && loading ? (
        <KpiGridSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="glass-panel rounded-2xl p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Clients
            </span>
            <p className="mt-2 font-mono text-2xl font-bold text-[#132243]">
              {stats?.totalClients ?? 0}
            </p>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Active Accounts
            </span>
            <p className="mt-2 font-mono text-2xl font-bold text-emerald-700">
              {stats?.activeClients ?? 0}
            </p>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Blocked Accounts
            </span>
            <p className="mt-2 font-mono text-2xl font-bold text-rose-700">
              {stats?.blockedClients ?? 0}
            </p>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Verified Clients
            </span>
            <p className="mt-2 font-mono text-2xl font-bold text-[#2477FB]">
              {stats?.verifiedClients ?? 0}
            </p>
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setStatus(tab.key);
                setPage(1);
              }}
              className={`smooth-transition rounded-xl px-3.5 py-2 text-xs font-semibold ${
                status === tab.key
                  ? "bg-[#132243] text-white"
                  : "text-slate-600 hover:bg-white/70 hover:text-[#132243]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {refreshing && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Updating...
            </span>
          )}
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search client name, email, business..."
              className="w-full rounded-xl border border-[#132243]/10 bg-white/70 py-2 pl-9 pr-3 text-xs text-[#132243] placeholder:text-slate-400 focus:border-[#2477FB] focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      {loading && clients.length === 0 ? (
        <TableSkeleton rows={7} cols={6} />
      ) : (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#132243]/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3.5 font-semibold">Client</th>
                  <th className="px-4 py-3.5 font-semibold">Platform / Business</th>
                  <th className="px-4 py-3.5 font-semibold">Balance</th>
                  <th className="px-4 py-3.5 font-semibold">Orders</th>
                  <th className="px-4 py-3.5 font-semibold">Status</th>
                  <th className="px-4 py-3.5 text-right font-semibold">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/6">
                {clients.map((c) => (
                  <tr key={c.id} className="hover:bg-white/45 smooth-transition">
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[#132243]">
                        {c.firstName} {c.lastName}
                      </div>
                      <div className="text-[11px] text-slate-500">{c.email}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {c.mobile}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-[#132243]/90">
                        {c.businessType || "General Merchant"}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                        {c.platformUrl || "--"}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono font-semibold text-[#132243] tabular-nums">
                      {formatINR(c.balance)}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-700 tabular-nums">
                      {c._count?.transactions ?? 0} txns
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={c.status} />
                        {c.isVerified && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#2477FB]/10 px-2 py-0.5 text-[10px] font-semibold text-[#2477FB]">
                            <ShieldCheck className="h-3 w-3" />
                            Verified
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void dispatch(fetchClientDetailThunk(c.id))}
                          className="glass-subtle inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-[#132243]/90 hover:bg-white"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        {c.status !== "active" ? (
                          <button
                            type="button"
                            disabled={pendingClientActions[c.id] === "status"}
                            onClick={() =>
                              void handleStatusChange(c.id, { status: "active" })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-65 cursor-pointer"
                          >
                            {pendingClientActions[c.id] === "status" ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5" />
                            )}
                            {pendingClientActions[c.id] === "status"
                              ? "Updating..."
                              : "Activate"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={pendingClientActions[c.id] === "status"}
                            onClick={() =>
                              void handleStatusChange(c.id, { status: "blocked" })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-65 cursor-pointer"
                          >
                            {pendingClientActions[c.id] === "status" ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Ban className="h-3.5 w-3.5" />
                            )}
                            {pendingClientActions[c.id] === "status"
                              ? "Updating..."
                              : "Block"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {clients.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No client records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-[#132243]/8 px-4 py-3 text-xs text-slate-600">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="glass-subtle rounded-lg px-3 py-1.5 font-semibold disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="glass-subtle rounded-lg px-3 py-1.5 font-semibold disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Client Financial & History Drawer */}
      {(selectedClientDetail || detailLoading) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#132243]/35 backdrop-blur-xs">
          <div className="glass-panel-elevated h-full w-full max-w-2xl overflow-y-auto p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-[#132243]/10 pb-4">
              <h2 className="text-base font-bold text-[#132243]">
                Client Portfolio & Transaction Ledger
              </h2>
              <button
                type="button"
                onClick={() => dispatch(clearSelectedClient())}
                className="rounded-xl p-2 text-slate-500 hover:bg-[#76AFF7]/12"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {detailLoading || !selectedClientDetail ? (
              <DetailDrawerSkeleton />
            ) : (
              <div className="space-y-6 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="text-base font-bold text-[#132243]">
                      {selectedClientDetail.client.firstName}{" "}
                      {selectedClientDetail.client.lastName}
                    </h3>
                    <p className="text-slate-600">{selectedClientDetail.client.email}</p>
                    <p className="font-mono text-slate-500">
                      {selectedClientDetail.client.mobile} · Last Login:{" "}
                      {formatDateTime(selectedClientDetail.client.lastLoginAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={selectedClientDetail.client.status} />
                    <button
                      type="button"
                      disabled={
                        pendingClientActions[selectedClientDetail.client.id] ===
                        "verify"
                      }
                      onClick={() =>
                        void handleStatusChange(selectedClientDetail.client.id, {
                          isVerified: !selectedClientDetail.client.isVerified,
                        })
                      }
                      className="glass-subtle inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-semibold text-[#132243]/90 hover:bg-white disabled:opacity-65 cursor-pointer"
                    >
                      {pendingClientActions[selectedClientDetail.client.id] ===
                      "verify" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2477FB]" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#2477FB]" />
                      )}
                      {pendingClientActions[selectedClientDetail.client.id] ===
                      "verify"
                        ? "Updating..."
                        : selectedClientDetail.client.isVerified
                          ? "Mark Unverified"
                          : "Verify Client"}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="glass-subtle rounded-xl p-3">
                    <span className="text-[11px] text-slate-500">Current Balance</span>
                    <p className="mt-1 font-mono text-sm font-bold text-[#132243]">
                      {formatINR(
                        selectedClientDetail.financialSummary.currentBalance
                      )}
                    </p>
                  </div>
                  <div className="glass-subtle rounded-xl p-3">
                    <span className="text-[11px] text-slate-500">Approved Vol.</span>
                    <p className="mt-1 font-mono text-sm font-bold text-emerald-700">
                      {formatINR(
                        selectedClientDetail.financialSummary.totalApprovedAmount
                      )}
                    </p>
                  </div>
                  <div className="glass-subtle rounded-xl p-3">
                    <span className="text-[11px] text-slate-500">Pending Vol.</span>
                    <p className="mt-1 font-mono text-sm font-bold text-amber-700">
                      {formatINR(
                        selectedClientDetail.financialSummary.totalPendingAmount
                      )}
                    </p>
                  </div>
                  <div className="glass-subtle rounded-xl p-3">
                    <span className="text-[11px] text-slate-500">Vendor Comm.</span>
                    <p className="mt-1 font-mono text-sm font-bold text-[#2477FB]">
                      {formatINR(
                        selectedClientDetail.financialSummary
                          .totalCommissionGenerated
                      )}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="font-bold text-[#132243]">
                    Recent Client Transactions (
                    {selectedClientDetail.recentTransactions.length})
                  </h4>
                  <div className="overflow-x-auto glass-subtle rounded-xl">
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-[#132243]/10 text-slate-500">
                          <th className="p-2.5">Txn ID</th>
                          <th className="p-2.5">Vendor</th>
                          <th className="p-2.5">Requested</th>
                          <th className="p-2.5">Comm.</th>
                          <th className="p-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-900/6">
                        {selectedClientDetail.recentTransactions.slice(0, 12).map((tx) => (
                          <tr key={tx.transactionId}>
                            <td className="p-2.5 font-mono font-semibold text-[#132243]/90">
                              {tx.transactionId}
                            </td>
                            <td className="p-2.5 text-slate-700">
                              {tx.vendor?.name || "Unassigned"}
                            </td>
                            <td className="p-2.5 font-mono text-[#132243]">
                              {formatINR(tx.requestedAmount || tx.allocatedAmount)}
                            </td>
                            <td className="p-2.5 font-mono text-[#2477FB]">
                              {formatINR(tx.commissionAmount)}
                            </td>
                            <td className="p-2.5">
                              <StatusBadge status={tx.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
