"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  X,
} from "lucide-react";
import { formatDateTime, formatINR } from "@/lib/apiClient";
import { supportRequest } from "@/lib/supportClient";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type {
  FinancialAuditLogRecord,
  FinancialRequestRecord,
  SupportActorMode,
} from "@/types/support";

const STAGE_ORDER = [
  "REQUESTED",
  "PROOF_SUBMITTED",
  "APPROVED",
  "PAYMENT_SENT",
  "VENDOR_CONFIRMED",
  "RECONCILIATION_COMPLETE",
];

const statusRank = (status: string): number => {
  if (status === "UNDER_REVIEW") return 1.5;
  if (status === "PAYMENT_PROCESSING") return 2.5;
  if (status === "AWAITING_VENDOR_CONFIRMATION") return 3.5;
  if (status === "CONFIRMATION_DISPUTED") return 4;
  if (status === "REJECTED") return -1;
  return STAGE_ORDER.indexOf(status);
};

export function FinancialTimelinePanel({
  request,
  auditLogs,
  actorMode,
  canReview = false,
  canExecute = false,
  canReconcile = false,
  onUpdated,
}: {
  request: FinancialRequestRecord;
  auditLogs: FinancialAuditLogRecord[];
  actorMode: SupportActorMode;
  canReview?: boolean;
  canExecute?: boolean;
  canReconcile?: boolean;
  onUpdated?: () => void;
}) {
  const [activeAction, setActiveAction] = useState<
    null | "review" | "execute" | "reconcile"
  >(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // Review state
  const [decision, setDecision] = useState<"APPROVED" | "REJECTED">("APPROVED");
  const [approvedAmount, setApprovedAmount] = useState(
    String(request.approvedAmount ?? request.requestedAmount ?? "")
  );
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");

  // Execute state
  const [txRef, setTxRef] = useState(request.transactionReference ?? "");
  const [executedAmount, setExecutedAmount] = useState(
    String(request.executedAmount ?? request.approvedAmount ?? request.requestedAmount ?? "")
  );
  const [paymentMethod, setPaymentMethod] = useState("IMPS / NEFT");
  const [proofUrl, setProofUrl] = useState("");

  // Reconcile state
  const [outcome, setOutcome] = useState<"RECONCILED" | "DISPUTE_RESOLVED">(
    "RECONCILED"
  );
  const [overrideReason, setOverrideReason] = useState("");

  const rank = statusRank(request.financialStatus);

  const handleActionSubmit = async () => {
    setSubmitting(true);
    setErrorMsg("");
    try {
      const basePath = `/support/financial/requests/${encodeURIComponent(request.id)}`;
      if (activeAction === "review") {
        await supportRequest(`${basePath}/review`, {
          actor: actorMode,
          method: "POST",
          body: {
            decision,
            approvedAmount: approvedAmount ? Number(approvedAmount) : undefined,
            rejectionReason: decision === "REJECTED" ? reason : undefined,
            notes,
          },
        });
      } else if (activeAction === "execute") {
        await supportRequest(`${basePath}/execute`, {
          actor: actorMode,
          method: "POST",
          body: {
            transactionReference: txRef,
            executedAmount: executedAmount ? Number(executedAmount) : undefined,
            paymentMethod,
            proofUrl: proofUrl.trim() || undefined,
            notes,
          },
        });
      } else if (activeAction === "reconcile") {
        await supportRequest(`${basePath}/reconcile`, {
          actor: actorMode,
          method: "POST",
          body: {
            outcome,
            notes,
            overrideReason: overrideReason.trim() || undefined,
          },
        });
      }
      setActiveAction(null);
      onUpdated?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Operation failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Summary Card */}
      <div className="rounded-2xl border border-[#132243]/10 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-sm font-bold text-[#132243]">
                {request.referenceCode}
              </span>
              <StatusBadge status={request.financialStatus} />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Entity: <span className="font-semibold text-slate-700">{request.entityType.replace(/_/g, " ")}</span>
              {request.transactionReference && (
                <>
                  {" "}• UTR / Ref:{" "}
                  <span className="font-mono font-semibold text-[#132243]/90">
                    {request.transactionReference}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canReview && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg("");
                  setActiveAction("review");
                }}
                className="rounded-xl border border-[#132243]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#132243]/90 hover:bg-[#76AFF7]/10"
              >
                Review Stage
              </button>
            )}
            {canExecute && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg("");
                  setActiveAction("execute");
                }}
                className="rounded-xl bg-[#2477FB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1B66E0]"
              >
                Execute Payment
              </button>
            )}
            {canReconcile && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg("");
                  setActiveAction("reconcile");
                }}
                className="rounded-xl bg-[#132243] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D3566]"
              >
                Reconcile
              </button>
            )}
          </div>
        </div>

        {/* Metrics & Separation of Duties */}
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Requested</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums text-[#132243]">
              {formatINR(request.requestedAmount)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Approved</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums text-[#132243]">
              {request.approvedAmount != null ? formatINR(request.approvedAmount) : "Pending"}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Executed Transfer</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums text-emerald-700">
              {request.executedAmount != null ? formatINR(request.executedAmount) : "—"}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Duty Separation</p>
            <p className="mt-0.5 truncate text-xs font-medium text-slate-700">
              Rev: {request.reviewedByRole || "—"} • Exec:{" "}
              {request.executedByRole || "—"}
            </p>
          </div>
        </div>

        {/* 6-Step Progress Bar */}
        <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-4 sm:grid-cols-6">
          {[
            { label: "Requested", idx: 0 },
            { label: "Proof", idx: 1 },
            { label: "Reviewed", idx: 2 },
            { label: "Sent", idx: 3 },
            { label: "Confirmed", idx: 4 },
            { label: "Reconciled", idx: 5 },
          ].map((step) => {
            const done = rank >= step.idx;
            const disputed =
              step.idx === 4 && request.financialStatus === "CONFIRMATION_DISPUTED";
            return (
              <div
                key={step.label}
                className={`rounded-xl border px-2.5 py-2 text-center text-[11px] font-semibold ${
                  disputed
                    ? "border-rose-300 bg-rose-50 text-rose-700"
                    : done
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                      : "border-slate-200 bg-[#132243]/[0.025] text-slate-400"
                }`}
              >
                {disputed ? "Disputed" : step.label}
              </div>
            );
          })}
        </div>

        {request.vendorDisputeReason && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Recipient Confirmation Disputed</p>
              <p className="mt-0.5">{request.vendorDisputeReason}</p>
            </div>
          </div>
        )}
      </div>

      {/* Append-Only Financial Audit History */}
      <div className="rounded-2xl border border-[#132243]/10 bg-white p-5 shadow-2xs">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
            <ShieldCheck className="h-4 w-4 text-[#2477FB]" />
            Immutable Financial Audit Log ({auditLogs.length})
          </h4>
        </div>

        <div className="mt-4 space-y-3">
          {auditLogs.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No immutable financial events logged yet.
            </p>
          ) : (
            auditLogs.map((log) => (
              <div
                key={log.id}
                className="flex gap-3 rounded-xl border border-slate-100 bg-[#132243]/[0.025] p-3"
              >
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-600">
                  {log.financialStatus === "RECONCILIATION_COMPLETE" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Clock className="h-3.5 w-3.5 text-[#2477FB]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#132243]">
                      {log.eventType.replace(/_/g, " ")}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                    <StatusBadge status={log.financialStatus} />
                    <span>
                      Actor: <strong>{log.actorName || log.actorRole}</strong> ({log.actorRole})
                    </span>
                    {log.transactionReference && (
                      <span className="font-mono text-[#132243]/90">
                        Ref: {log.transactionReference}
                      </span>
                    )}
                    {log.executedAmount != null && (
                      <span className="font-semibold tabular-nums text-emerald-700">
                        Paid: {formatINR(log.executedAmount)}
                      </span>
                    )}
                  </div>
                  {log.reason && (
                    <p className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-700 border border-slate-200/70">
                      Note / Reason: {log.reason}
                    </p>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Modal for Review / Execute / Reconcile */}
      {activeAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={() => setActiveAction(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-[#132243]">
                {activeAction === "review"
                  ? "Financial Request Review"
                  : activeAction === "execute"
                    ? "Execute Payment Transfer"
                    : "Final Financial Reconciliation"}
              </h3>
              <button
                type="button"
                onClick={() => setActiveAction(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {errorMsg && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 border border-rose-200">
                  {errorMsg}
                </p>
              )}

              {activeAction === "review" && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Decision
                    </label>
                    <select
                      value={decision}
                      onChange={(e) =>
                        setDecision(e.target.value as "APPROVED" | "REJECTED")
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    >
                      <option value="APPROVED">Approve Review Stage</option>
                      <option value="REJECTED">Reject Request</option>
                    </select>
                  </div>
                  {decision === "APPROVED" ? (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Approved Amount (INR)
                      </label>
                      <input
                        type="number"
                        value={approvedAmount}
                        onChange={(e) => setApprovedAmount(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Rejection Reason *
                      </label>
                      <textarea
                        rows={2}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                        placeholder="Specify exact compliance or proof discrepancy..."
                      />
                    </div>
                  )}
                </>
              )}

              {activeAction === "execute" && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Unique UTR / Transaction Reference *
                    </label>
                    <input
                      type="text"
                      value={txRef}
                      onChange={(e) => setTxRef(e.target.value)}
                      placeholder="UTR / Bank Reference Number"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Executed Amount
                      </label>
                      <input
                        type="number"
                        value={executedAmount}
                        onChange={(e) => setExecutedAmount(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Payment Rail
                      </label>
                      <input
                        type="text"
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Transfer Proof URL (optional)
                    </label>
                    <input
                      type="url"
                      value={proofUrl}
                      onChange={(e) => setProofUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>
                </>
              )}

              {activeAction === "reconcile" && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Reconciliation Outcome
                    </label>
                    <select
                      value={outcome}
                      onChange={(e) =>
                        setOutcome(
                          e.target.value as "RECONCILED" | "DISPUTE_RESOLVED"
                        )
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    >
                      <option value="RECONCILED">Reconciliation Complete</option>
                      <option value="DISPUTE_RESOLVED">Dispute Resolved & Reconciled</option>
                    </select>
                  </div>
                  {request.financialStatus !== "VENDOR_CONFIRMED" && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-amber-800">
                        Override Reason (recipient has not confirmed yet)
                      </label>
                      <textarea
                        rows={2}
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                        className="w-full rounded-xl border border-amber-300 bg-amber-50/40 px-3 py-2 text-xs"
                        placeholder="Mandatory explanation if reconciling prior to recipient confirmation..."
                      />
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Audit Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  placeholder="Optional verification notes recorded in FinancialAuditLog..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveAction(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleActionSubmit()}
                  className="rounded-xl bg-[#132243] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D3566] disabled:opacity-50"
                >
                  {submitting ? "Saving..." : "Confirm Action"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
