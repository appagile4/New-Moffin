"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { formatDateTime } from "@/lib/apiClient";
import { supportRequest, uploadSupportFormData } from "@/lib/supportClient";
import { supportSocket } from "@/lib/supportSocket";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type {
  SupportActorMode,
  SupportTicketPriority,
  SupportTicketRecord,
  SupportTicketStatus,
} from "@/types/support";

const CATEGORIES = [
  "PAYMENT_ISSUE",
  "ORDER_ISSUE",
  "REFUND_REQUEST",
  "VENDOR_COMMUNICATION",
  "PRODUCT_SERVICE_ISSUE",
  "ACCOUNT_ISSUE",
  "TECHNICAL_ISSUE",
  "PAYMENT_NOT_RECEIVED",
  "PAYMENT_PROOF_ISSUE",
  "ACCOUNT_VERIFICATION",
  "ORDER_DISPUTE",
  "CUSTOMER_COMPLAINT",
  "TRANSACTION_DISPUTE",
  "PLATFORM_TECHNICAL_ISSUE",
  "OTHER",
];

export function TicketsBoard({
  actorMode = "support_staff",
  baseHref = "/support-dashboard/tickets",
  chatHref = "/support-dashboard/live-chat",
}: {
  actorMode?: SupportActorMode;
  baseHref?: string;
  chatHref?: string;
}) {
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [financialOnly, setFinancialOnly] = useState(false);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [search, setSearch] = useState("");

  // Optional create ticket modal (for staff logging a ticket on behalf of customer/vendor)
  const [createOpen, setCreateOpen] = useState(false);
  const [reqRole, setReqRole] = useState<"CUSTOMER" | "VENDOR">("CUSTOMER");
  const [targetUserId, setTargetUserId] = useState("");
  const [newCategory, setNewCategory] = useState("PAYMENT_ISSUE");
  const [newPriority, setNewPriority] = useState<SupportTicketPriority>("HIGH");
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState("");

  const loadTickets = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      qs.set("page", String(page));
      qs.set("limit", "20");
      if (statusFilter !== "all") qs.set("status", statusFilter);
      if (priorityFilter !== "all") qs.set("priority", priorityFilter);
      if (roleFilter !== "all") qs.set("requesterRole", roleFilter);
      if (financialOnly) qs.set("isFinancialDispute", "true");
      if (overdueOnly) qs.set("overdueOnly", "true");
      if (search.trim()) qs.set("search", search.trim());

      const data = await supportRequest<{
        tickets: SupportTicketRecord[];
        pagination: { totalPages: number };
      }>(`/support/tickets?${qs.toString()}`, { actor: actorMode });
      setTickets(data.tickets);
      setTotalPages(data.pagination?.totalPages || 1);
      setErrorMsg("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load tickets.");
    } finally {
      setLoading(false);
    }
  }, [
    actorMode,
    financialOnly,
    overdueOnly,
    page,
    priorityFilter,
    roleFilter,
    search,
    statusFilter,
  ]);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadTickets();
    }, 0);
    return () => clearTimeout(id);
  }, [loadTickets]);

  useEffect(() => {
    return supportSocket.subscribe({
      actor: actorMode,
      onEvent: (event) => {
        if (event.startsWith("support_ticket:")) {
          void loadTickets();
        }
      },
    });
  }, [actorMode, loadTickets]);

  const handleCreateTicket = async () => {
    setCreating(true);
    setCreateErr("");
    try {
      const fd = new FormData();
      fd.append("requesterRole", reqRole);
      if (reqRole === "VENDOR") fd.append("vendorId", targetUserId.trim());
      else fd.append("clientId", targetUserId.trim());
      fd.append("category", newCategory);
      fd.append("priority", newPriority);
      fd.append("title", newTitle.trim());
      fd.append("description", newDesc.trim());
      newFiles.forEach((f) => fd.append("attachments", f));

      await uploadSupportFormData("/support/tickets", fd, { actor: actorMode });
      setCreateOpen(false);
      setNewTitle("");
      setNewDesc("");
      setTargetUserId("");
      setNewFiles([]);
      await loadTickets();
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : "Failed to log ticket.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="rounded-2xl border border-[#132243]/10 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[230px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search ticket #, subject, customer, vendor..."
              className="w-full rounded-xl border border-slate-200 bg-[#132243]/[0.03] py-2 pr-3 pl-8 text-xs focus:border-[#2477FB] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">All Statuses</option>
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

            <select
              value={priorityFilter}
              onChange={(e) => {
                setPage(1);
                setPriorityFilter(e.target.value);
              }}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">All Priorities</option>
              {(["CRITICAL", "URGENT", "HIGH", "NORMAL", "LOW"] as SupportTicketPriority[]).map(
                (p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                )
              )}
            </select>

            <select
              value={roleFilter}
              onChange={(e) => {
                setPage(1);
                setRoleFilter(e.target.value);
              }}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">Customer &amp; Vendor</option>
              <option value="CUSTOMER">Customers Only</option>
              <option value="VENDOR">Vendors Only</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setPage(1);
                setFinancialOnly((v) => !v);
              }}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                financialOnly
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-[#76AFF7]/10"
              }`}
            >
              Financial Only
            </button>

            <button
              type="button"
              onClick={() => {
                setPage(1);
                setOverdueOnly((v) => !v);
              }}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                overdueOnly
                  ? "border-rose-300 bg-rose-50 text-rose-800"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-[#76AFF7]/10"
              }`}
            >
              Overdue SLA
            </button>

            <button
              type="button"
              onClick={() => void loadTickets()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D3566]"
            >
              <Plus className="h-3.5 w-3.5" />
              Log Ticket
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Tickets Table */}
      <div className="overflow-hidden rounded-2xl border border-[#132243]/10 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-[#132243]/[0.025] text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Ticket</th>
                <th className="px-4 py-3">Requester</th>
                <th className="px-4 py-3">Category &amp; Flags</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Assignee</th>
                <th className="px-4 py-3">Updated</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    Loading support queue...
                  </td>
                </tr>
              ) : tickets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    No complaints match the current filter criteria.
                  </td>
                </tr>
              ) : (
                tickets.map((t) => {
                  const reqName =
                    t.requesterRole === "CUSTOMER"
                      ? `${t.client?.firstName || ""} ${t.client?.lastName || ""}`.trim() ||
                        t.client?.email ||
                        "Customer"
                      : `${t.vendor?.firstName || ""} ${t.vendor?.lastName || ""}`.trim() ||
                        t.vendor?.email ||
                        "Vendor";
                  return (
                    <tr key={t.id} className="hover:bg-[#76AFF7]/10 transition">
                      <td className="px-4 py-3.5">
                        <Link
                          href={`${baseHref}/${t.id}`}
                          className="font-mono font-bold text-[#2477FB] hover:underline"
                        >
                          {t.ticketNumber}
                        </Link>
                        <p className="mt-0.5 max-w-[260px] truncate font-medium text-[#132243]/90">
                          {t.title}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-[#132243]/90">{reqName}</p>
                        <span
                          className={`inline-block mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            t.requesterRole === "VENDOR"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-[#1CDEF7]/18 text-[#0E7490]"
                          }`}
                        >
                          {t.requesterRole}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="font-medium text-slate-700">
                          {t.category.replace(/_/g, " ")}
                        </span>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {t.isFinancialDispute && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              <ShieldAlert className="h-2.5 w-2.5" /> Dispute
                            </span>
                          )}
                          {t.isOverdue && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                              <AlertTriangle className="h-2.5 w-2.5" /> SLA Overdue
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={t.priority} />
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={t.status} />
                      </td>
                      <td className="px-4 py-3.5">
                        {t.assignedStaff ? (
                          <div>
                            <p className="font-semibold text-[#132243]/90">
                              {t.assignedStaff.name}
                            </p>
                            <p className="font-mono text-[10px] text-slate-400">
                              {t.assignedStaff.staffCode}
                            </p>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-slate-500 whitespace-nowrap">
                        {formatDateTime(t.lastActivityAt)}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {t.conversation?.id && (
                            <Link
                              href={`${chatHref}?conversationId=${t.conversation.id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
                            >
                              <MessageSquare className="h-3 w-3" />
                              Chat
                            </Link>
                          )}
                          <Link
                            href={`${baseHref}/${t.id}`}
                            className="rounded-lg bg-[#132243] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D3566]"
                          >
                            Inspect
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-3 py-1 font-semibold disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-200 px-3 py-1 font-semibold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Create Ticket Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-[#132243]">
                Log Support Ticket on Behalf of Account
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              {createErr && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-rose-700 border border-rose-200">
                  {createErr}
                </p>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Requester Type
                  </label>
                  <select
                    value={reqRole}
                    onChange={(e) =>
                      setReqRole(e.target.value as "CUSTOMER" | "VENDOR")
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  >
                    <option value="CUSTOMER">Customer</option>
                    <option value="VENDOR">Vendor</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Account UUID *
                  </label>
                  <input
                    type="text"
                    value={targetUserId}
                    onChange={(e) => setTargetUserId(e.target.value)}
                    placeholder="Client or Vendor UUID"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Category
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Priority
                  </label>
                  <select
                    value={newPriority}
                    onChange={(e) =>
                      setNewPriority(e.target.value as SupportTicketPriority)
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
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Subject *
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Concise summary of the complaint or dispute..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Detailed Description *
                </label>
                <textarea
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Include transaction numbers, UTR, error codes, or dispute notes..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Evidence Attachments (optional, max 5)
                </label>
                <input
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp,.pdf,.mp4"
                  onChange={(e) =>
                    setNewFiles(Array.from(e.target.files || []).slice(0, 5))
                  }
                  className="block w-full text-xs text-slate-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={creating || !targetUserId.trim() || !newTitle.trim() || !newDesc.trim()}
                  onClick={() => void handleCreateTicket()}
                  className="rounded-xl bg-[#132243] px-4 py-2 font-semibold text-white hover:bg-[#1D3566] disabled:opacity-50"
                >
                  {creating ? "Creating..." : "Create Ticket"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
