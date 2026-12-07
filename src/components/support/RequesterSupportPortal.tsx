"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Landmark,
  LogOut,
  MessageSquare,
  Paperclip,
  Plus,
  Send,
  ShieldCheck,
  Star,
  Ticket,
} from "lucide-react";
import { API_BASE_URL } from "@/lib/apiConfig";
import { formatDateTime, formatINR } from "@/lib/apiClient";
import {
  getRequesterSupportRole,
  getRequesterSupportToken,
  setRequesterSupportSession,
  supportRequest,
  uploadSupportFormData,
} from "@/lib/supportClient";
import { supportSocket } from "@/lib/supportSocket";
import { AttachmentChipList } from "@/components/support/AttachmentViewerModal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type {
  FinancialRequestRecord,
  SupportConversationRecord,
  SupportMessageRecord,
  SupportTicketRecord,
} from "@/types/support";

interface RefBundle {
  topUps: Array<{ id: string; topUpId: string; requestedAmount: number; status: string }>;
  withdrawals: Array<{ id: string; withdrawalId: string; amount: number; status: string }>;
  orders: Array<{ id: string; transactionId: string; requestedAmount: number; status: string }>;
  clientWithdrawals: Array<{ id: string; withdrawalId: string; amount: number; status: string }>;
  reconciliations: FinancialRequestRecord[];
}

const CUSTOMER_CATEGORIES = [
  { value: "PAYMENT_ISSUE", label: "Payment Issue" },
  { value: "ORDER_ISSUE", label: "Order Issue" },
  { value: "REFUND_REQUEST", label: "Refund / Withdrawal Dispute" },
  { value: "VENDOR_COMMUNICATION", label: "Vendor Communication" },
  { value: "PRODUCT_SERVICE_ISSUE", label: "Service Issue" },
  { value: "ACCOUNT_ISSUE", label: "Account Issue" },
  { value: "TECHNICAL_ISSUE", label: "Technical Issue" },
  { value: "OTHER", label: "Other Inquiry" },
];

const VENDOR_CATEGORIES = [
  { value: "PAYMENT_NOT_RECEIVED", label: "Payment Not Received" },
  { value: "PAYMENT_PROOF_ISSUE", label: "Payment Proof / UTR Issue" },
  { value: "TRANSACTION_DISPUTE", label: "Commission / Transaction Dispute" },
  { value: "ORDER_DISPUTE", label: "Order Dispute" },
  { value: "ACCOUNT_VERIFICATION", label: "KYC / Document Review" },
  { value: "CUSTOMER_COMPLAINT", label: "Customer Complaint" },
  { value: "PLATFORM_TECHNICAL_ISSUE", label: "Platform Technical Issue" },
  { value: "OTHER", label: "Other Issue" },
];

export function RequesterSupportPortal() {
  const [role, setRole] = useState<"client" | "vendor">(() => {
    const saved = getRequesterSupportRole();
    return saved || "client";
  });
  const [authenticatedRole, setAuthenticatedRole] = useState<"client" | "vendor" | null>(
    () => {
      const tok = getRequesterSupportToken();
      const saved = getRequesterSupportRole();
      return tok && saved ? saved : null;
    }
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");

  const [activeTab, setActiveTab] = useState<"tickets" | "new" | "chat" | "payouts">(
    "tickets"
  );
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketRecord | null>(null);
  const [refs, setRefs] = useState<RefBundle | null>(null);

  // New ticket form
  const [category, setCategory] = useState(() => {
    const saved = getRequesterSupportRole();
    return saved === "vendor" ? "PAYMENT_NOT_RECEIVED" : "PAYMENT_ISSUE";
  });
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedRefId, setSelectedRefId] = useState("");
  const [ticketFiles, setTicketFiles] = useState<File[]>([]);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  // Ticket reply + rating
  const [ticketReplyText, setTicketReplyText] = useState("");
  const [ratingVal, setRatingVal] = useState(5);
  const [ratingFeedback, setRatingFeedback] = useState("");

  // Live Chat state
  const [conversation, setConversation] = useState<SupportConversationRecord | null>(
    null
  );
  const [messages, setMessages] = useState<SupportMessageRecord[]>([]);
  const [chatText, setChatText] = useState("");
  const [chatFiles, setChatFiles] = useState<File[]>([]);
  const [typingName, setTypingName] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Confirmation dispute note
  const [disputeReasons, setDisputeReasons] = useState<Record<string, string>>({});

  const loadPortalData = useCallback(async () => {
    if (!authenticatedRole) return;
    try {
      const [tktRes, refRes] = await Promise.all([
        supportRequest<{ tickets: SupportTicketRecord[] }>("/support/tickets?limit=30", {
          actor: authenticatedRole,
        }),
        supportRequest<RefBundle>("/support/my-financial-references", {
          actor: authenticatedRole,
        }),
      ]);
      setTickets(tktRes.tickets);
      setRefs(refRes);
    } catch (err) {
      setFeedbackMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Failed to load portal data.",
      });
    }
  }, [authenticatedRole]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadPortalData();
    }, 0);
    return () => clearTimeout(t);
  }, [loadPortalData]);

  const startOrLoadChat = useCallback(
    async (ticketId?: string) => {
      if (!authenticatedRole) return;
      try {
        const res = await supportRequest<{
          conversation: SupportConversationRecord;
          messages: SupportMessageRecord[];
        }>("/support/conversations/start", {
          actor: authenticatedRole,
          method: "POST",
          body: { ticketId },
        });
        setConversation(res.conversation);
        setMessages(res.messages);
        supportSocket.joinConversation(res.conversation.id, authenticatedRole);
        setActiveTab("chat");
      } catch (err) {
        setFeedbackMsg({
          tone: "err",
          text: err instanceof Error ? err.message : "Unable to open live chat.",
        });
      }
    },
    [authenticatedRole]
  );

  useEffect(() => {
    if (!authenticatedRole) return;
    return supportSocket.subscribe({
      actor: authenticatedRole,
      onEvent: (event, payload) => {
        const p = (payload ?? {}) as Record<string, unknown>;
        if (event === "new_message" && p.conversationId === conversation?.id) {
          const msg = p.message as SupportMessageRecord | undefined;
          if (msg) {
            setMessages((prev) =>
              prev.some(
                (m) =>
                  m.id === msg.id ||
                  (msg.clientMessageId && m.clientMessageId === msg.clientMessageId)
              )
                ? prev
                : [...prev, msg]
            );
          }
          setTypingName(null);
        } else if (
          event === "typing_indicator" &&
          p.conversationId === conversation?.id
        ) {
          setTypingName(p.isTyping ? String(p.senderName || "Support Agent") : null);
        } else if (
          event.startsWith("support_ticket:") ||
          event === "financial_audit:updated"
        ) {
          void loadPortalData();
        }
      },
    });
  }, [authenticatedRole, conversation?.id, loadPortalData]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError("");
    try {
      const endpoint =
        role === "vendor" ? "/auth/vendor/login" : "/auth/client/login";
      const res = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        message?: string;
        data?: { token?: string };
      };
      if (!res.ok || json.success === false || !json.data?.token) {
        throw new Error(json.message || "Authentication failed.");
      }
      setRequesterSupportSession(json.data.token, role);
      setAuthenticatedRole(role);
      setCategory(role === "vendor" ? "PAYMENT_NOT_RECEIVED" : "PAYMENT_ISSUE");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    setRequesterSupportSession(null, null);
    supportSocket.disconnect();
    setAuthenticatedRole(null);
    setTickets([]);
    setSelectedTicket(null);
    setConversation(null);
    setMessages([]);
  };

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    if (!authenticatedRole) return;
    setSubmittingTicket(true);
    setFeedbackMsg(null);
    try {
      const fd = new FormData();
      fd.append("category", category);
      fd.append("title", title.trim());
      fd.append("description", description.trim());
      if (selectedRefId) {
        if (authenticatedRole === "vendor") {
          if (refs?.topUps.some((t) => t.id === selectedRefId)) {
            fd.append("relatedTopUpId", selectedRefId);
          } else if (refs?.withdrawals.some((w) => w.id === selectedRefId)) {
            fd.append("relatedWithdrawalId", selectedRefId);
          }
        } else {
          if (refs?.orders.some((o) => o.id === selectedRefId)) {
            fd.append("relatedOrderId", selectedRefId);
          } else if (refs?.clientWithdrawals.some((w) => w.id === selectedRefId)) {
            fd.append("relatedClientWithdrawalId", selectedRefId);
          }
        }
      }
      ticketFiles.forEach((f) => fd.append("attachments", f));
      setUploadPct(0);
      const res = await uploadSupportFormData<{ ticket: SupportTicketRecord }>(
        "/support/tickets",
        fd,
        { actor: authenticatedRole, onProgress: setUploadPct }
      );
      setTitle("");
      setDescription("");
      setSelectedRefId("");
      setTicketFiles([]);
      setUploadPct(null);
      setFeedbackMsg({
        tone: "ok",
        text: `Ticket ${res.ticket.ticketNumber} submitted cleanly.`,
      });
      await loadPortalData();
      setActiveTab("tickets");
    } catch (err) {
      setUploadPct(null);
      setFeedbackMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Failed to submit ticket.",
      });
    } finally {
      setSubmittingTicket(false);
    }
  };

  const handleTicketReply = async () => {
    if (!authenticatedRole || !selectedTicket || !ticketReplyText.trim()) return;
    try {
      const res = await supportRequest<{ ticket: SupportTicketRecord }>(
        `/support/tickets/${selectedTicket.id}/reply`,
        {
          actor: authenticatedRole,
          method: "POST",
          body: { body: ticketReplyText.trim() },
        }
      );
      setTicketReplyText("");
      setSelectedTicket(res.ticket);
      await loadPortalData();
    } catch (err) {
      setFeedbackMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Reply failed.",
      });
    }
  };

  const handleRateTicket = async () => {
    if (!authenticatedRole || !selectedTicket) return;
    try {
      await supportRequest(`/support/tickets/${selectedTicket.id}/rate`, {
        actor: authenticatedRole,
        method: "POST",
        body: { rating: ratingVal, feedback: ratingFeedback.trim() },
      });
      setRatingFeedback("");
      setFeedbackMsg({ tone: "ok", text: "Thank you for your feedback!" });
      const refreshed = await supportRequest<{ ticket: SupportTicketRecord }>(
        `/support/tickets/${selectedTicket.id}`,
        { actor: authenticatedRole }
      );
      setSelectedTicket(refreshed.ticket);
    } catch (err) {
      setFeedbackMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Rating failed.",
      });
    }
  };

  const handleSendChat = async () => {
    if (!authenticatedRole || !conversation) return;
    const text = chatText.trim();
    if (!text && chatFiles.length === 0) return;

    const clientMessageId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `req-${Date.now()}`;

    try {
      if (chatFiles.length === 0) {
        const ack = await supportSocket.sendMessageAck(
          { conversationId: conversation.id, body: text, clientMessageId },
          authenticatedRole
        );
        if (!ack.ok) {
          const res = await supportRequest<{ message: SupportMessageRecord }>(
            `/support/conversations/${conversation.id}/messages`,
            {
              actor: authenticatedRole,
              method: "POST",
              body: { body: text, clientMessageId },
            }
          );
          setMessages((prev) =>
            prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
          );
        }
      } else {
        const fd = new FormData();
        fd.append("body", text);
        fd.append("clientMessageId", clientMessageId);
        chatFiles.forEach((f) => fd.append("attachments", f));
        const res = await uploadSupportFormData<{ message: SupportMessageRecord }>(
          `/support/conversations/${conversation.id}/messages`,
          fd,
          { actor: authenticatedRole }
        );
        setMessages((prev) =>
          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
        );
      }
      setChatText("");
      setChatFiles([]);
    } catch (err) {
      setFeedbackMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Unable to send message.",
      });
    }
  };

  const handleConfirmPayout = async (
    reconId: string,
    confirmed: boolean
  ) => {
    if (!authenticatedRole) return;
    const disputeReason = disputeReasons[reconId]?.trim();
    if (!confirmed && !disputeReason) {
      setFeedbackMsg({
        tone: "err",
        text: "Please enter a brief discrepancy note before disputing.",
      });
      return;
    }
    try {
      await supportRequest(`/support/financial/requests/${reconId}/confirm-receipt`, {
        actor: authenticatedRole,
        method: "POST",
        body: { confirmed, disputeReason },
      });
      setFeedbackMsg({
        tone: "ok",
        text: confirmed
          ? "Amount received confirmed and logged in audit trail."
          : "Discrepancy reported to Financial Support Desk.",
      });
      await loadPortalData();
    } catch (err) {
      setFeedbackMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Confirmation action failed.",
      });
    }
  };

  if (!authenticatedRole) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6 space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#76AFF7]/15 px-3 py-1 text-[11px] font-bold text-[#2477FB]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Customer &amp; Vendor Resolution Portal
            </span>
            <h2 className="text-lg font-bold text-[#132243]">
              Track Complaints, Financial Disputes &amp; Live Support Chat
            </h2>
            <p className="text-xs leading-relaxed text-slate-600">
              Sign in with your Mofinn Customer or Vendor account to attach bank proofs, confirm payout receipts, submit transaction disputes, and chat live with our support specialists.
            </p>
          </div>

          <form
            onSubmit={(e) => void handleLogin(e)}
            className="lg:col-span-6 rounded-xl border border-slate-200 bg-[#132243]/[0.025] p-4 space-y-3"
          >
            <div className="flex gap-2">
              {(["client", "vendor"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                    role === r
                      ? "bg-[#132243] text-white"
                      : "border border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {r === "client" ? "Customer Account" : "Vendor Partner"}
                </button>
              ))}
            </div>

            {authError && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {authError}
              </p>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Account email *"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-[#2477FB] focus:outline-none"
              />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password *"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-[#2477FB] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full rounded-xl bg-[#2477FB] py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#1B66E0] disabled:opacity-50"
            >
              {authLoading ? "Signing In..." : `Sign In as ${role === "client" ? "Customer" : "Vendor"}`}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const categories =
    authenticatedRole === "vendor" ? VENDOR_CATEGORIES : CUSTOMER_CATEGORIES;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "tickets", label: `My Tickets (${tickets.length})`, icon: Ticket },
              { id: "new", label: "Raise Complaint", icon: Plus },
              { id: "chat", label: "Live Support Chat", icon: MessageSquare },
              {
                id: "payouts",
                label: `Financial Confirmations (${refs?.reconciliations.length ?? 0})`,
                icon: Landmark,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (t.id === "chat" && !conversation) {
                    void startOrLoadChat();
                  } else {
                    setActiveTab(t.id);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  activeTab === t.id
                    ? "bg-[#132243] text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-[#76AFF7]/10"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out ({authenticatedRole})
        </button>
      </div>

      {feedbackMsg && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedbackMsg.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {feedbackMsg.text}
        </div>
      )}

      {activeTab === "tickets" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 text-xs">
          <div className="space-y-2 lg:col-span-5 max-h-[420px] overflow-y-auto pr-1">
            {tickets.length === 0 ? (
              <p className="rounded-xl border border-slate-100 bg-[#132243]/[0.03] p-6 text-center text-slate-500">
                No tickets submitted yet.
              </p>
            ) : (
              tickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={async () => {
                    const detail = await supportRequest<{
                      ticket: SupportTicketRecord;
                    }>(`/support/tickets/${t.id}`, { actor: authenticatedRole });
                    setSelectedTicket(detail.ticket);
                  }}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    selectedTicket?.id === t.id
                      ? "border-[#76AFF7]/60 bg-[#76AFF7]/12"
                      : "border-slate-200 hover:bg-[#76AFF7]/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#2477FB]">
                      {t.ticketNumber}
                    </span>
                    <StatusBadge status={t.status} />
                  </div>
                  <p className="mt-1 font-semibold text-[#132243]">{t.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {t.category.replace(/_/g, " ")} • {formatDateTime(t.createdAt)}
                  </p>
                </button>
              ))
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-[#132243]/[0.025] p-4 lg:col-span-7">
            {!selectedTicket ? (
              <p className="py-16 text-center text-slate-400">
                Select a ticket on the left to inspect replies, attach proof, or open live chat.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <span className="font-mono font-bold text-[#2477FB]">
                      {selectedTicket.ticketNumber}
                    </span>
                    <h3 className="text-sm font-bold text-[#132243]">
                      {selectedTicket.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => void startOrLoadChat(selectedTicket.id)}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#132243] px-3 py-1.5 font-semibold text-white"
                  >
                    <MessageSquare className="h-3.5 w-3.5" /> Open Chat
                  </button>
                </div>

                <p className="whitespace-pre-wrap rounded-xl bg-white p-3 text-slate-700 border border-slate-100">
                  {selectedTicket.description}
                </p>

                {selectedTicket.attachments && selectedTicket.attachments.length > 0 && (
                  <AttachmentChipList
                    attachments={selectedTicket.attachments}
                    actor={authenticatedRole}
                  />
                )}

                <div className="flex gap-2 pt-2">
                  <input
                    type="text"
                    value={ticketReplyText}
                    onChange={(e) => setTicketReplyText(e.target.value)}
                    placeholder="Add follow-up message..."
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2"
                  />
                  <button
                    type="button"
                    onClick={() => void handleTicketReply()}
                    className="rounded-xl bg-[#2477FB] px-4 py-2 font-semibold text-white"
                  >
                    Reply
                  </button>
                </div>

                {(selectedTicket.status === "RESOLVED" ||
                  selectedTicket.status === "CLOSED") &&
                  !selectedTicket.rating && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2">
                      <p className="flex items-center gap-1 font-bold text-emerald-900">
                        <Star className="h-3.5 w-3.5" /> Rate Your Resolution Experience
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setRatingVal(n)}
                            className={`rounded-lg px-2.5 py-1 font-bold ${
                              ratingVal === n
                                ? "bg-emerald-700 text-white"
                                : "bg-white border border-slate-200 text-slate-700"
                            }`}
                          >
                            {n} ★
                          </button>
                        ))}
                        <input
                          type="text"
                          value={ratingFeedback}
                          onChange={(e) => setRatingFeedback(e.target.value)}
                          placeholder="Optional feedback..."
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRateTicket()}
                          className="rounded-lg bg-[#132243] px-3 py-1.5 font-semibold text-white"
                        >
                          Submit Rating
                        </button>
                      </div>
                    </div>
                  )}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "new" && (
        <form onSubmit={(e) => void handleCreateTicket(e)} className="space-y-3 text-xs max-w-2xl">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Complaint Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              >
                {categories.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Linked Transaction / Reference (optional)
              </label>
              <select
                value={selectedRefId}
                onChange={(e) => setSelectedRefId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              >
                <option value="">General Inquiry (No transaction linked)</option>
                {authenticatedRole === "vendor" ? (
                  <>
                    {(refs?.topUps || []).map((t) => (
                      <option key={t.id} value={t.id}>
                        Top-Up {t.topUpId} • {formatINR(t.requestedAmount)} ({t.status})
                      </option>
                    ))}
                    {(refs?.withdrawals || []).map((w) => (
                      <option key={w.id} value={w.id}>
                        Withdrawal {w.withdrawalId} • {formatINR(w.amount)} ({w.status})
                      </option>
                    ))}
                  </>
                ) : (
                  <>
                    {(refs?.orders || []).map((o) => (
                      <option key={o.id} value={o.id}>
                        Order {o.transactionId} • {formatINR(o.requestedAmount)} ({o.status})
                      </option>
                    ))}
                    {(refs?.clientWithdrawals || []).map((w) => (
                      <option key={w.id} value={w.id}>
                        Withdrawal {w.withdrawalId} • {formatINR(w.amount)} ({w.status})
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>
          </div>

          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Brief complaint summary *"
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
          />

          <textarea
            rows={4}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Explain issue clearly with UTR, bank reference, date, or expected vs received amount..."
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 font-semibold text-slate-700 hover:bg-[#76AFF7]/10">
              <Paperclip className="h-3.5 w-3.5" />
              <span>
                {ticketFiles.length > 0
                  ? `${ticketFiles.length} proof file(s) attached`
                  : "Attach receipt, screenshot, PDF or MP4 (max 5)"}
              </span>
              <input
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,.pdf,.mp4"
                onChange={(e) =>
                  setTicketFiles(Array.from(e.target.files || []).slice(0, 5))
                }
                className="hidden"
              />
            </label>

            <button
              type="submit"
              disabled={submittingTicket}
              className="rounded-xl bg-[#2477FB] px-5 py-2.5 font-bold text-white hover:bg-[#1B66E0] disabled:opacity-50"
            >
              {submittingTicket
                ? `Submitting${uploadPct !== null ? ` (${uploadPct}%)` : "..."}`
                : "Submit Support Ticket"}
            </button>
          </div>
        </form>
      )}

      {activeTab === "chat" && (
        <div className="flex h-[420px] flex-col rounded-xl border border-slate-200 bg-[#132243]/[0.025] overflow-hidden text-xs">
          <div className="border-b border-slate-200 bg-white px-4 py-2.5 flex items-center justify-between">
            <span className="font-bold text-[#132243]">
              {conversation
                ? `${conversation.conversationCode} • Live Support Desk`
                : "Connecting to Support Desk..."}
            </span>
            {conversation && <StatusBadge status={conversation.status} />}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {messages.map((m) => {
              const isMine =
                m.senderType ===
                (authenticatedRole === "vendor" ? "VENDOR" : "CUSTOMER");
              return (
                <div
                  key={m.id}
                  className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 ${
                      isMine
                        ? "bg-[#132243] text-white"
                        : "border border-slate-200 bg-white text-[#132243]/90"
                    }`}
                  >
                    <p className="text-[10px] font-semibold opacity-75">
                      {m.senderName}
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap">{m.body}</p>
                    {m.attachments && m.attachments.length > 0 && (
                      <AttachmentChipList
                        attachments={m.attachments}
                        actor={authenticatedRole}
                        compact
                      />
                    )}
                  </div>
                </div>
              );
            })}
            {typingName && (
              <p className="text-[11px] italic text-slate-500">
                {typingName} is typing...
              </p>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="border-t border-slate-200 bg-white p-2.5 flex items-center gap-2">
            <label className="cursor-pointer rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-[#76AFF7]/10">
              <Paperclip className="h-4 w-4" />
              <input
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,.pdf,.mp4"
                onChange={(e) =>
                  setChatFiles(Array.from(e.target.files || []).slice(0, 5))
                }
                className="hidden"
              />
            </label>
            <input
              type="text"
              value={chatText}
              onChange={(e) => {
                setChatText(e.target.value);
                if (conversation) supportSocket.emitTyping(conversation.id, true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleSendChat();
                }
              }}
              placeholder={
                chatFiles.length > 0
                  ? `${chatFiles.length} file(s) ready — add message...`
                  : "Message Mofinn Support Desk..."
              }
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2"
            />
            <button
              type="button"
              onClick={() => void handleSendChat()}
              className="inline-flex items-center gap-1 rounded-xl bg-[#132243] px-4 py-2 font-semibold text-white"
            >
              <Send className="h-3.5 w-3.5" /> Send
            </button>
          </div>
        </div>
      )}

      {activeTab === "payouts" && (
        <div className="space-y-3 text-xs">
          {(refs?.reconciliations || []).length === 0 ? (
            <p className="rounded-xl border border-slate-100 bg-[#132243]/[0.03] p-6 text-center text-slate-500">
              No financial payout reconciliation items found for this account.
            </p>
          ) : (
            refs?.reconciliations.map((r) => {
              const awaitingConfirm =
                r.financialStatus === "PAYMENT_SENT" ||
                r.financialStatus === "AWAITING_VENDOR_CONFIRMATION";
              return (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-200 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-[#132243]">
                        {r.referenceCode}
                      </span>
                      <span className="ml-2 text-slate-500">
                        {r.entityType.replace(/_/g, " ")} •{" "}
                        <strong>{formatINR(r.requestedAmount)}</strong>
                      </span>
                    </div>
                    <StatusBadge status={r.financialStatus} />
                  </div>

                  {r.transactionReference && (
                    <p className="font-mono text-[11px] text-slate-600">
                      UTR / Reference: {r.transactionReference}
                    </p>
                  )}

                  {awaitingConfirm && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        onClick={() => void handleConfirmPayout(r.id, true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Confirm Amount Received
                      </button>
                      <input
                        type="text"
                        value={disputeReasons[r.id] || ""}
                        onChange={(e) =>
                          setDisputeReasons((prev) => ({
                            ...prev,
                            [r.id]: e.target.value,
                          }))
                        }
                        placeholder="Reason if amount missing or mismatched..."
                        className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5"
                      />
                      <button
                        type="button"
                        onClick={() => void handleConfirmPayout(r.id, false)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Dispute Receipt
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
