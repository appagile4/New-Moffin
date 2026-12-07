"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  MessageSquare,
  Paperclip,
  Send,
  ShieldAlert,
} from "lucide-react";
import { formatDateTime } from "@/lib/apiClient";
import { supportRequest, uploadSupportFormData } from "@/lib/supportClient";
import { supportSocket } from "@/lib/supportSocket";
import { AttachmentChipList } from "@/components/support/AttachmentViewerModal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type {
  SupportActorMode,
  SupportStaffRecord,
  SupportTicketPriority,
  SupportTicketRecord,
  SupportTicketStatus,
} from "@/types/support";

export function TicketDetailView({
  ticketId,
  actorMode = "support_staff",
  backHref = "/support-dashboard/tickets",
  chatBaseHref = "/support-dashboard/live-chat",
  canAssign = false,
  canEscalate = false,
  canChangeStatus = false,
  canInternalNote = false,
}: {
  ticketId: string;
  actorMode?: SupportActorMode;
  backHref?: string;
  chatBaseHref?: string;
  canAssign?: boolean;
  canEscalate?: boolean;
  canChangeStatus?: boolean;
  canInternalNote?: boolean;
}) {
  const [ticket, setTicket] = useState<SupportTicketRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [staffList, setStaffList] = useState<SupportStaffRecord[]>([]);

  const [replyText, setReplyText] = useState("");
  const [replyFiles, setReplyFiles] = useState<File[]>([]);
  const [replySending, setReplySending] = useState(false);

  const [noteText, setNoteText] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);

  const [assignId, setAssignId] = useState("");
  const [escReason, setEscReason] = useState("");
  const [escalating, setEscalating] = useState(false);

  const [resolutionNotes, setResolutionNotes] = useState("");
  const [resolving, setResolving] = useState(false);

  const loadTicket = useCallback(async () => {
    try {
      const data = await supportRequest<{ ticket: SupportTicketRecord }>(
        `/support/tickets/${encodeURIComponent(ticketId)}`,
        { actor: actorMode }
      );
      setTicket(data.ticket);
      setAssignId(data.ticket.assignedStaff?.id || "");
      setErrorMsg("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load ticket.");
    } finally {
      setLoading(false);
    }
  }, [actorMode, ticketId]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadTicket();
    }, 0);
    return () => clearTimeout(t);
  }, [loadTicket]);

  useEffect(() => {
    if (!canAssign) return;
    supportRequest<{ staff: SupportStaffRecord[] }>("/support/staff/assignable", {
      actor: actorMode,
    })
      .then((res) => setStaffList(res.staff))
      .catch(() => undefined);
  }, [actorMode, canAssign]);

  useEffect(() => {
    return supportSocket.subscribe({
      actor: actorMode,
      onEvent: (event, payload) => {
        const p = (payload ?? {}) as { ticketId?: string };
        if (event.startsWith("support_ticket:") && (!p.ticketId || p.ticketId === ticket?.id)) {
          void loadTicket();
        }
      },
    });
  }, [actorMode, loadTicket, ticket?.id]);

  const handleFieldUpdate = async (fields: {
    status?: SupportTicketStatus;
    priority?: SupportTicketPriority;
  }) => {
    try {
      await supportRequest(`/support/tickets/${encodeURIComponent(ticketId)}`, {
        actor: actorMode,
        method: "PATCH",
        body: fields,
      });
      await loadTicket();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update ticket.");
    }
  };

  const handleAssign = async (staffId: string) => {
    if (!staffId) return;
    try {
      await supportRequest(
        `/support/tickets/${encodeURIComponent(ticketId)}/assign`,
        {
          actor: actorMode,
          method: "POST",
          body: { staffId },
        }
      );
      await loadTicket();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to assign ticket.");
    }
  };

  const handleEscalate = async () => {
    if (!escReason.trim()) return;
    setEscalating(true);
    try {
      await supportRequest(
        `/support/tickets/${encodeURIComponent(ticketId)}/escalate`,
        {
          actor: actorMode,
          method: "POST",
          body: { reason: escReason.trim(), newPriority: "CRITICAL" },
        }
      );
      setEscReason("");
      await loadTicket();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Escalation failed.");
    } finally {
      setEscalating(false);
    }
  };

  const handlePublicReply = async () => {
    if (!replyText.trim() && replyFiles.length === 0) return;
    setReplySending(true);
    try {
      const fd = new FormData();
      fd.append("body", replyText.trim());
      replyFiles.forEach((f) => fd.append("attachments", f));
      await uploadSupportFormData(
        `/support/tickets/${encodeURIComponent(ticketId)}/reply`,
        fd,
        { actor: actorMode }
      );
      setReplyText("");
      setReplyFiles([]);
      await loadTicket();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Reply failed.");
    } finally {
      setReplySending(false);
    }
  };

  const handleAddInternalNote = async () => {
    if (!noteText.trim()) return;
    setNoteSaving(true);
    try {
      await supportRequest(
        `/support/tickets/${encodeURIComponent(ticketId)}/internal-note`,
        {
          actor: actorMode,
          method: "POST",
          body: { content: noteText.trim() },
        }
      );
      setNoteText("");
      await loadTicket();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to add note.");
    } finally {
      setNoteSaving(false);
    }
  };

  const handleResolve = async () => {
    setResolving(true);
    try {
      await supportRequest(
        `/support/tickets/${encodeURIComponent(ticketId)}/resolve`,
        {
          actor: actorMode,
          method: "POST",
          body: { resolutionNotes: resolutionNotes.trim() || "Resolved by support." },
        }
      );
      setResolutionNotes("");
      await loadTicket();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Resolution failed.");
    } finally {
      setResolving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
        Loading complaint record &amp; audit trail...
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs text-rose-700">
        {errorMsg || "Ticket not found."}
      </div>
    );
  }

  const requesterName =
    ticket.requesterRole === "CUSTOMER"
      ? `${ticket.client?.firstName || ""} ${ticket.client?.lastName || ""}`.trim() ||
        "Customer"
      : `${ticket.vendor?.firstName || ""} ${ticket.vendor?.lastName || ""}`.trim() ||
        "Vendor";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Queue
        </Link>

        {ticket.conversation?.id && (
          <Link
            href={`${chatBaseHref}?conversationId=${ticket.conversation.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2477FB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1B66E0]"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Open Live Chat Thread
          </Link>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Main Ticket Content & Replies */}
        <div className="space-y-4 lg:col-span-8">
          <div className="rounded-2xl border border-[#132243]/10 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#2477FB]">
                    {ticket.ticketNumber}
                  </span>
                  <StatusBadge status={ticket.status} />
                  <StatusBadge status={ticket.priority} />
                  {ticket.isFinancialDispute && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                      <ShieldAlert className="h-3 w-3" /> Financial Dispute
                    </span>
                  )}
                  {ticket.isOverdue && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                      <AlertTriangle className="h-3 w-3" /> SLA Breached
                    </span>
                  )}
                </div>
                <h2 className="mt-2 text-base font-bold text-[#132243]">
                  {ticket.title}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Filed by <strong>{requesterName}</strong> ({ticket.requesterRole}) •{" "}
                  {ticket.category.replace(/_/g, " ")} • {formatDateTime(ticket.createdAt)}
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-100 bg-[#132243]/[0.025] p-4 text-xs leading-relaxed text-[#132243]/90 whitespace-pre-wrap">
              {ticket.description}
            </div>

            {ticket.attachments && ticket.attachments.length > 0 && (
              <div className="mt-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Submitted Evidence &amp; Attachments ({ticket.attachments.length})
                </p>
                <AttachmentChipList attachments={ticket.attachments} actor={actorMode} />
              </div>
            )}
          </div>

          {/* Public Reply Box */}
          <div className="rounded-2xl border border-[#132243]/10 bg-white p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Send Public Reply to Requester
            </h3>
            <textarea
              rows={3}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Write a clear response visible to the customer or vendor..."
              className="w-full rounded-xl border border-slate-200 bg-[#132243]/[0.025] p-3 text-xs focus:border-[#2477FB] focus:bg-white focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-[#76AFF7]/10">
                <Paperclip className="h-3.5 w-3.5" />
                <span>
                  {replyFiles.length > 0
                    ? `${replyFiles.length} file(s) attached`
                    : "Attach files"}
                </span>
                <input
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp,.pdf,.mp4"
                  onChange={(e) =>
                    setReplyFiles(Array.from(e.target.files || []).slice(0, 5))
                  }
                  className="hidden"
                />
              </label>

              <button
                type="button"
                disabled={replySending || (!replyText.trim() && replyFiles.length === 0)}
                onClick={() => void handlePublicReply()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D3566] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {replySending ? "Sending..." : "Post Reply"}
              </button>
            </div>
          </div>

          {/* Internal Staff Notes */}
          {canInternalNote && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 space-y-3">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-900">
                <Lock className="h-3.5 w-3.5" />
                Internal Investigation Notes (Staff &amp; SuperAdmin Only)
              </h3>
              <div className="space-y-2">
                {(ticket.internalNotes || []).map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl border border-amber-200/80 bg-white p-3 text-xs"
                  >
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-[#132243]/90">
                        {n.authorName} ({n.authorRole})
                      </span>
                      <span>{formatDateTime(n.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-slate-700 whitespace-pre-wrap">{n.content}</p>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Record internal verification findings..."
                  className="flex-1 rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={noteSaving || !noteText.trim()}
                  onClick={() => void handleAddInternalNote()}
                  className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  {noteSaving ? "Saving..." : "Add Note"}
                </button>
              </div>
            </div>
          )}

          {/* Ticket Audit History */}
          <div className="rounded-2xl border border-[#132243]/10 bg-white p-5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Ticket Activity Log
            </h3>
            <div className="mt-3 space-y-2">
              {(ticket.history || []).map((h) => (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-[#132243]/[0.03] px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-[#132243]/90">{h.action}</span>
                    {h.actorName && (
                      <span className="text-slate-500"> by {h.actorName}</span>
                    )}
                    {h.note && <span className="text-slate-600"> — {h.note}</span>}
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {formatDateTime(h.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Sidebar Controls */}
        <div className="space-y-4 lg:col-span-4 text-xs">
          <div className="rounded-2xl border border-[#132243]/10 bg-white p-4 space-y-3">
            <h3 className="font-bold uppercase tracking-wider text-[11px] text-slate-500">
              Workflow Controls
            </h3>

            {canChangeStatus && (
              <>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Status
                  </label>
                  <select
                    value={ticket.status}
                    onChange={(e) =>
                      void handleFieldUpdate({
                        status: e.target.value as SupportTicketStatus,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  >
                    {(
                      [
                        "NEW",
                        "OPEN",
                        "ASSIGNED",
                        "IN_PROGRESS",
                        "WAITING_FOR_CUSTOMER",
                        "WAITING_FOR_VENDOR",
                        "WAITING_FOR_FINANCE",
                        "ESCALATED",
                        "RESOLVED",
                        "CLOSED",
                        "REOPENED",
                      ] as SupportTicketStatus[]
                    ).map((s) => (
                      <option key={s} value={s}>
                        {s.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Priority
                  </label>
                  <select
                    value={ticket.priority}
                    onChange={(e) =>
                      void handleFieldUpdate({
                        priority: e.target.value as SupportTicketPriority,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  >
                    {(["LOW", "NORMAL", "HIGH", "URGENT", "CRITICAL"] as SupportTicketPriority[]).map(
                      (p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </>
            )}

            {canAssign && staffList.length > 0 && (
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Assign Specialist
                </label>
                <div className="flex gap-2">
                  <select
                    value={assignId}
                    onChange={(e) => setAssignId(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 px-2.5 py-2"
                  >
                    <option value="">Select staff...</option>
                    {staffList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.staffCode})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!assignId}
                    onClick={() => void handleAssign(assignId)}
                    className="rounded-xl bg-[#132243] px-3 py-2 font-semibold text-white disabled:opacity-40"
                  >
                    Assign
                  </button>
                </div>
              </div>
            )}

            <div className="border-t border-slate-100 pt-3 space-y-1 text-[11px] text-slate-600">
              <div className="flex justify-between">
                <span>First Response SLA</span>
                <span className="font-semibold">{formatDateTime(ticket.firstResponseDueAt)}</span>
              </div>
              <div className="flex justify-between">
                <span>Resolution SLA</span>
                <span className="font-semibold">{formatDateTime(ticket.resolutionDueAt)}</span>
              </div>
            </div>
          </div>

          {canEscalate && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 space-y-2.5">
              <h3 className="font-bold text-rose-900">Escalate Complaint</h3>
              <textarea
                rows={2}
                value={escReason}
                onChange={(e) => setEscReason(e.target.value)}
                placeholder="Reason for urgent/critical escalation..."
                className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2"
              />
              <button
                type="button"
                disabled={escalating || !escReason.trim()}
                onClick={() => void handleEscalate()}
                className="w-full rounded-xl bg-rose-600 py-2 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {escalating ? "Escalating..." : "Escalate to Senior Desk"}
              </button>
            </div>
          )}

          {canChangeStatus &&
            ticket.status !== "RESOLVED" &&
            ticket.status !== "CLOSED" && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2.5">
                <h3 className="flex items-center gap-1.5 font-bold text-emerald-900">
                  <CheckCircle2 className="h-4 w-4" />
                  Resolve Complaint
                </h3>
                <textarea
                  rows={2}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="Final resolution summary..."
                  className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2"
                />
                <button
                  type="button"
                  disabled={resolving}
                  onClick={() => void handleResolve()}
                  className="w-full rounded-xl bg-emerald-700 py-2 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {resolving ? "Resolving..." : "Mark Resolved"}
                </button>
              </div>
            )}

          {ticket.rating && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="font-bold text-[#132243]/90">
                CSAT Rating: {ticket.rating.rating} / 5
              </p>
              {ticket.rating.feedback && (
                <p className="mt-1 text-slate-600">“{ticket.rating.feedback}”</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
