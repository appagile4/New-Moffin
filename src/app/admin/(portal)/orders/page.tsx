"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ListOrdered, Save, Search } from "lucide-react";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToastBanner } from "@/components/ui/ToastBanner";
import { useAdminRealtimeRefresh } from "@/hooks/useAdminRealtimeRefresh";
import { formatDateTime, formatINR } from "@/lib/apiClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  fetchClientTransactionsThunk,
  fetchFcfsQueueThunk,
  reorderFcfsQueueThunk,
} from "@/store/slices/ordersSlice";

const ORDER_STATUSES = [
  { key: "all", label: "All Orders" },
  { key: "APPROVED", label: "Approved" },
  { key: "AWAITING_VENDOR_VERIFICATION", label: "Awaiting Vendor Verify" },
  { key: "PAYMENT_SUBMITTED", label: "Payment Submitted" },
  { key: "ASSIGNED", label: "Assigned" },
  { key: "REJECTED", label: "Rejected" },
];

export default function AdminOrdersPage() {
  const dispatch = useAppDispatch();
  const { transactions, summary, pagination, queue, loading, queueLoading, reordering, error } =
    useAppSelector((state) => state.orders);

  const [tab, setTab] = useState<"transactions" | "fcfs">("transactions");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [customQueue, setCustomQueue] = useState<typeof queue | null>(null);
  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  const displayedQueue = customQueue ?? queue;
  const activeToast = toast ?? (error ? { tone: "error" as const, message: error } : null);

  const loadTransactions = useCallback(
    (silent = false) => {
      void dispatch(
        fetchClientTransactionsThunk({ status, search, page, limit: 15, silent })
      );
    },
    [dispatch, status, search, page]
  );

  useEffect(() => {
    if (tab === "transactions") {
      loadTransactions();
    } else {
      void dispatch(fetchFcfsQueueThunk());
    }
  }, [tab, loadTransactions, dispatch]);

  useAdminRealtimeRefresh(
    ["client_payment:updated", "queue:updated", "vendor:updated", "wallet:updated"],
    () => {
      if (tab === "transactions") {
        loadTransactions(true);
      } else if (!customQueue) {
        void dispatch(fetchFcfsQueueThunk({ silent: true }));
      }
    }
  );

  const moveVendor = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= displayedQueue.length) return;
    const copy = [...displayedQueue];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    setCustomQueue(copy);
  };

  const saveQueueOrder = async () => {
    const vendorOrder = displayedQueue.map((item) => item.vendorId);
    const res = await dispatch(reorderFcfsQueueThunk({ vendorOrder }));
    if (reorderFcfsQueueThunk.fulfilled.match(res)) {
      setToast({ tone: "success", message: "FCFS priority rotation saved." });
      setCustomQueue(null);
      void dispatch(fetchFcfsQueueThunk());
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

      {/* Sub-navigation Switcher */}
      <div className="glass-panel rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("transactions")}
            className={`smooth-transition rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === "transactions"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-white/70"
            }`}
          >
            Client Transactions
          </button>
          <button
            type="button"
            onClick={() => setTab("fcfs")}
            className={`smooth-transition inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === "fcfs"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-white/70"
            }`}
          >
            <ListOrdered className="h-3.5 w-3.5" />
            FCFS Priority Queue
          </button>
        </div>
      </div>

      {tab === "transactions" ? (
        <>
          {summary && (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="glass-panel rounded-2xl p-4">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Requested Volume
                </span>
                <p className="mt-2 font-mono text-xl font-bold text-slate-900">
                  {formatINR(summary.totalRequestedVolume)}
                </p>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Approved Volume
                </span>
                <p className="mt-2 font-mono text-xl font-bold text-emerald-700">
                  {formatINR(summary.totalApprovedVolume)}
                </p>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Vendor Commission Paid
                </span>
                <p className="mt-2 font-mono text-xl font-bold text-indigo-700">
                  {formatINR(summary.totalCommissionDistributed)}
                </p>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Status Breakdown
                </span>
                <p className="mt-2 font-mono text-xs font-semibold text-slate-800">
                  {summary.approvedCount} Approved · {summary.pendingCount} Pending ·{" "}
                  {summary.rejectedCount} Rejected
                </p>
              </div>
            </div>
          )}

          <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {ORDER_STATUSES.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => {
                    setStatus(s.key);
                    setPage(1);
                  }}
                  className={`smooth-transition rounded-xl px-3 py-1.5 text-xs font-semibold ${
                    status === s.key
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-white/70"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search Txn ID, UTR, client, vendor..."
                className="w-full rounded-xl border border-slate-900/10 bg-white/70 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {loading ? (
            <TableSkeleton rows={7} cols={6} />
          ) : (
            <div className="glass-panel rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-900/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="px-4 py-3.5 font-semibold">Transaction / UTR</th>
                      <th className="px-4 py-3.5 font-semibold">Client</th>
                      <th className="px-4 py-3.5 font-semibold">Assigned Vendor</th>
                      <th className="px-4 py-3.5 font-semibold">Amount</th>
                      <th className="px-4 py-3.5 font-semibold">Tier & Commission</th>
                      <th className="px-4 py-3.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900/6">
                    {transactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-white/45">
                        <td className="px-4 py-3.5">
                          <div className="font-mono font-semibold text-slate-900">
                            {tx.transactionId}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            UTR: {tx.externalTransactionId || "--"}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {formatDateTime(tx.createdAt)}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-slate-800">
                            {tx.client
                              ? `${tx.client.firstName} ${tx.client.lastName}`
                              : "--"}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {tx.client?.email || "--"}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-medium text-slate-800">
                            {tx.vendor
                              ? `${tx.vendor.firstName} ${tx.vendor.lastName}`
                              : "Unassigned"}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Method: {tx.paymentMethod}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono tabular-nums">
                          <div className="font-semibold text-slate-900">
                            {formatINR(tx.requestedAmount)}
                          </div>
                          {tx.approvedAmount > 0 && (
                            <div className="text-[11px] text-emerald-700">
                              Appr: {formatINR(tx.approvedAmount)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono tabular-nums">
                          <div className="text-slate-700">
                            {tx.tierAtTransaction || "Standard"}
                          </div>
                          <div className="text-[11px] font-semibold text-indigo-700">
                            {formatINR(tx.commissionAmount)} (
                            {tx.commissionPercentage}%)
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge status={tx.status} />
                        </td>
                      </tr>
                    ))}
                    {transactions.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                          No orders matched your filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between border-t border-slate-900/8 px-4 py-3 text-xs text-slate-600">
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
        </>
      ) : queueLoading ? (
        <TableSkeleton rows={6} cols={5} />
      ) : (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-900/10 p-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                FCFS Vendor Routing Sequence
              </h2>
              <p className="text-xs text-slate-500">
                Reorder vendors up or down to control client payment allocation
                priority, then save rotation order.
              </p>
            </div>
            <button
              type="button"
              disabled={reordering}
              onClick={() => void saveQueueOrder()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {reordering ? "Saving..." : "Save Queue Priority"}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-900/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3 font-semibold">Rank</th>
                  <th className="px-4 py-3 font-semibold">Vendor</th>
                  <th className="px-4 py-3 font-semibold">Allocated Txns / Vol.</th>
                  <th className="px-4 py-3 font-semibold">Queue Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Reorder</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/6">
                {displayedQueue.map((entry, idx) => (
                  <tr key={entry.id} className="hover:bg-white/45">
                    <td className="px-4 py-3 font-mono font-bold text-indigo-800">
                      #{idx + 1}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {entry.vendor
                          ? `${entry.vendor.firstName} ${entry.vendor.lastName}`
                          : entry.vendorId}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {entry.vendor?.email || "--"}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      <div className="font-semibold text-slate-800">
                        {entry.totalAllocatedTransactions} orders
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {formatINR(entry.totalAllocatedVolume)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={entry.isActive ? "active" : "inactive"} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveVendor(idx, -1)}
                          aria-label="Move priority up"
                          className="glass-subtle rounded-lg p-1.5 text-slate-700 hover:bg-white disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === displayedQueue.length - 1}
                          onClick={() => moveVendor(idx, 1)}
                          aria-label="Move priority down"
                          className="glass-subtle rounded-lg p-1.5 text-slate-700 hover:bg-white disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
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
