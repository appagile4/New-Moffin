"use client";

import { useCallback, useEffect, useState } from "react";
import { Landmark, RefreshCw, Search } from "lucide-react";
import { formatDateTime, formatINR } from "@/lib/apiClient";
import { supportRequest } from "@/lib/supportClient";
import { supportSocket } from "@/lib/supportSocket";
import { FinancialTimelinePanel } from "@/components/support/FinancialTimelinePanel";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type {
  FinancialAuditLogRecord,
  FinancialRequestRecord,
  SupportActorMode,
} from "@/types/support";

export function FinancialOperationsConsole({
  actorMode = "support_staff",
  canReview = false,
  canExecute = false,
  canReconcile = false,
}: {
  actorMode?: SupportActorMode;
  canReview?: boolean;
  canExecute?: boolean;
  canReconcile?: boolean;
}) {
  const [requests, setRequests] = useState<FinancialRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [entityType, setEntityType] = useState("all");
  const [finStatus, setFinStatus] = useState("all");
  const [search, setSearch] = useState("");

  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<{
    request: FinancialRequestRecord;
    auditLogs: FinancialAuditLogRecord[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (entityType !== "all") qs.set("entityType", entityType);
      if (finStatus !== "all") qs.set("financialStatus", finStatus);
      if (search.trim()) qs.set("search", search.trim());

      const data = await supportRequest<{ requests: FinancialRequestRecord[] }>(
        `/support/financial/requests?${qs.toString()}`,
        { actor: actorMode }
      );
      setRequests(data.requests);
      if (!selectedId && data.requests.length > 0) {
        setSelectedId(data.requests[0].id);
      }
      setErrorMsg("");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load financial records."
      );
    } finally {
      setLoading(false);
    }
  }, [actorMode, entityType, finStatus, search, selectedId]);

  const loadDetail = useCallback(
    async (id: string) => {
      if (!id) return;
      setDetailLoading(true);
      try {
        const res = await supportRequest<{
          reconciliation: FinancialRequestRecord;
          timeline: FinancialAuditLogRecord[];
        }>(`/support/financial/requests/${encodeURIComponent(id)}`, {
          actor: actorMode,
        });
        setDetail({
          request: res.reconciliation,
          auditLogs: res.timeline || [],
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Access restricted.");
      } finally {
        setDetailLoading(false);
      }
    },
    [actorMode]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void loadList();
    }, 0);
    return () => clearTimeout(t);
  }, [loadList]);

  useEffect(() => {
    if (!selectedId) return;
    const t = setTimeout(() => {
      void loadDetail(selectedId);
    }, 0);
    return () => clearTimeout(t);
  }, [selectedId, loadDetail]);

  useEffect(() => {
    return supportSocket.subscribe({
      actor: actorMode,
      onEvent: (event) => {
        if (event === "financial_audit:updated") {
          void loadList();
          if (selectedId) void loadDetail(selectedId);
        }
      },
    });
  }, [actorMode, loadDetail, loadList, selectedId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#132243]/10 bg-white p-4">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reference code, UTR, vendor..."
            className="w-full rounded-xl border border-slate-200 bg-[#132243]/[0.03] py-2 pr-3 pl-8 text-xs focus:border-[#2477FB] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2"
          >
            <option value="all">All Payment Types</option>
            <option value="TOP_UP">Vendor Top-Ups</option>
            <option value="VENDOR_WITHDRAWAL">Vendor Withdrawals</option>
            <option value="CLIENT_WITHDRAWAL">Customer Withdrawals</option>
            <option value="CLIENT_TRANSACTION">Customer Orders</option>
          </select>

          <select
            value={finStatus}
            onChange={(e) => setFinStatus(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-2"
          >
            <option value="all">All Audit Stages</option>
            <option value="REQUESTED">Requested</option>
            <option value="PROOF_SUBMITTED">Proof Submitted</option>
            <option value="APPROVED">Approved</option>
            <option value="PAYMENT_SENT">Payment Sent</option>
            <option value="AWAITING_VENDOR_CONFIRMATION">Awaiting Confirmation</option>
            <option value="VENDOR_CONFIRMED">Vendor Confirmed</option>
            <option value="CONFIRMATION_DISPUTED">Confirmation Disputed</option>
            <option value="RECONCILIATION_COMPLETE">Reconciliation Complete</option>
            <option value="REJECTED">Rejected</option>
          </select>

          <button
            type="button"
            onClick={() => void loadList()}
            className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-[#76AFF7]/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#132243]/10 bg-white lg:col-span-5 overflow-hidden">
          <div className="border-b border-slate-100 px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Reconciliation Queue ({requests.length})
          </div>
          <div className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
            {loading ? (
              <p className="p-8 text-center text-xs text-slate-400">Loading queue...</p>
            ) : requests.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-400">
                No matching financial records.
              </p>
            ) : (
              requests.map((req) => (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => setSelectedId(req.id)}
                  className={`w-full px-4 py-3 text-left transition ${
                    selectedId === req.id
                      ? "bg-[#76AFF7]/18 border-l-3 border-l-[#2477FB]"
                      : "hover:bg-[#76AFF7]/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#132243]">
                      {req.referenceCode}
                    </span>
                    <StatusBadge status={req.financialStatus} />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      {req.entityType.replace(/_/g, " ")}
                    </span>
                    <span className="font-bold tabular-nums text-[#132243]">
                      {formatINR(req.requestedAmount)}
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] text-slate-400">
                    Updated {formatDateTime(req.updatedAt)}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-7">
          {detailLoading || !detail ? (
            <div className="flex h-72 flex-col items-center justify-center rounded-2xl border border-[#132243]/10 bg-white text-xs text-slate-400">
              <Landmark className="mb-2 h-8 w-8 text-slate-200" />
              {detailLoading
                ? "Loading audit timeline..."
                : "Select a financial record to inspect separation-of-duties & audit trail."}
            </div>
          ) : (
            <FinancialTimelinePanel
              request={detail.request}
              auditLogs={detail.auditLogs}
              actorMode={actorMode}
              canReview={canReview}
              canExecute={canExecute}
              canReconcile={canReconcile}
              onUpdated={() => {
                void loadList();
                void loadDetail(detail.request.id);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
