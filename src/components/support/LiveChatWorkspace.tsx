"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Check,
  CheckCheck,
  FileUp,
  Info,
  Lock,
  MessageSquare,
  Paperclip,
  Reply,
  Search,
  Send,
  X,
} from "lucide-react";
import { formatDateTime, formatINR } from "@/lib/apiClient";
import {
  supportRequest,
  uploadSupportFormData,
} from "@/lib/supportClient";
import { supportSocket } from "@/lib/supportSocket";
import { AttachmentChipList } from "@/components/support/AttachmentViewerModal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type {
  SupportActorMode,
  SupportAttachmentRecord,
  SupportConversationRecord,
  SupportMessageRecord,
  SupportStaffRecord,
} from "@/types/support";

interface ContextData {
  recentOrders?: Array<{
    id: string;
    transactionId?: string;
    requestedAmount: number;
    status: string;
    createdAt: string;
  }>;
  recentTopUps?: Array<{
    id: string;
    topUpId?: string;
    requestedAmount: number;
    status: string;
    createdAt: string;
  }>;
  recentWithdrawals?: Array<{
    id: string;
    withdrawalId?: string;
    amount: number;
    status: string;
    createdAt: string;
  }>;
}

export function LiveChatWorkspace({
  actorMode = "support_staff",
  canAssign = false,
  canInternalNote = false,
  ticketBasePath = "/support-dashboard/tickets",
  vendorBasePath = "/support-dashboard/vendors",
  customerBasePath = "/support-dashboard/customers",
}: {
  actorMode?: SupportActorMode;
  canAssign?: boolean;
  canInternalNote?: boolean;
  ticketBasePath?: string;
  vendorBasePath?: string;
  customerBasePath?: string;
}) {
  const searchParams = useSearchParams();
  const initialConvParam = searchParams.get("conversationId") || "";

  const [conversations, setConversations] = useState<SupportConversationRecord[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"active" | "unassigned" | "closed">("active");
  const [scopeMine, setScopeMine] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [roleFilter, setRoleFilter] = useState<"ALL" | "CUSTOMER" | "VENDOR">("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [activeId, setActiveId] = useState<string>(initialConvParam);
  const [activeConv, setActiveConv] = useState<SupportConversationRecord | null>(null);
  const [messages, setMessages] = useState<SupportMessageRecord[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [contextData, setContextData] = useState<ContextData>({});
  const [threadLoading, setThreadLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);

  const [assignableStaff, setAssignableStaff] = useState<SupportStaffRecord[]>([]);
  const [composerText, setComposerText] = useState("");
  const [isInternalMode, setIsInternalMode] = useState(false);
  const [replyTo, setReplyTo] = useState<SupportMessageRecord | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [typingUser, setTypingUser] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchConversations = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      qs.set("status", statusFilter);
      if (scopeMine) qs.set("scope", "mine");
      if (unreadOnly) qs.set("unreadOnly", "true");
      if (roleFilter !== "ALL") qs.set("participantRole", roleFilter);
      if (searchQuery.trim()) qs.set("search", searchQuery.trim());

      const data = await supportRequest<{
        conversations: SupportConversationRecord[];
      }>(`/support/conversations?${qs.toString()}`, { actor: actorMode });
      setConversations(data.conversations);
      if (!activeId && data.conversations.length > 0) {
        setActiveId(initialConvParam || data.conversations[0].id);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to load chats.");
    } finally {
      setListLoading(false);
    }
  }, [actorMode, activeId, initialConvParam, roleFilter, scopeMine, searchQuery, statusFilter, unreadOnly]);

  const fetchThread = useCallback(
    async (convId: string, beforeIso?: string) => {
      if (!convId) return;
      if (beforeIso) setLoadingOlder(true);
      else setThreadLoading(true);

      try {
        const qs = beforeIso ? `?before=${encodeURIComponent(beforeIso)}&limit=50` : "?limit=50";
        const data = await supportRequest<{
          conversation: SupportConversationRecord;
          messages: SupportMessageRecord[];
          hasMore: boolean;
          context?: ContextData;
        }>(`/support/conversations/${convId}/messages${qs}`, { actor: actorMode });

        setActiveConv(data.conversation);
        setHasMore(Boolean(data.hasMore));
        if (data.context) setContextData(data.context);

        if (beforeIso) {
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            const older = data.messages.filter((m) => !seen.has(m.id));
            return [...older, ...prev];
          });
        } else {
          setMessages(data.messages);
          void supportRequest(`/support/conversations/${convId}/read`, {
            actor: actorMode,
            method: "POST",
          }).catch(() => undefined);
          supportSocket.emitRead(convId);
        }
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : "Failed to load conversation."
        );
      } finally {
        setThreadLoading(false);
        setLoadingOlder(false);
      }
    },
    [actorMode]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchConversations();
    }, 0);
    return () => clearTimeout(t);
  }, [fetchConversations]);

  useEffect(() => {
    if (!canAssign) return;
    let mounted = true;
    const loadStaff = async () => {
      try {
        const data = await supportRequest<{ staff: SupportStaffRecord[] }>(
          "/support/staff/assignable",
          { actor: actorMode }
        );
        if (mounted) setAssignableStaff(data.staff);
      } catch {
        // ignore if forbidden
      }
    };
    void loadStaff();
    return () => {
      mounted = false;
    };
  }, [actorMode, canAssign]);

  useEffect(() => {
    if (!activeId) return;
    const t = setTimeout(() => {
      void fetchThread(activeId);
    }, 0);
    supportSocket.joinConversation(activeId, actorMode);
    return () => {
      clearTimeout(t);
      supportSocket.leaveConversation(activeId);
    };
  }, [activeId, actorMode, fetchThread]);

  useEffect(() => {
    if (!loadingOlder) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, loadingOlder]);

  useEffect(() => {
    const unsub = supportSocket.subscribe({
      actor: actorMode,
      onEvent: (event, rawPayload) => {
        const p = (rawPayload ?? {}) as Record<string, unknown>;
        if (event === "new_message") {
          const msg = p.message as SupportMessageRecord | undefined;
          const convId = String(p.conversationId ?? "");
          if (msg && convId === activeId) {
            setMessages((prev) => {
              if (
                prev.some(
                  (m) =>
                    m.id === msg.id ||
                    (msg.clientMessageId && m.clientMessageId === msg.clientMessageId)
                )
              ) {
                return prev;
              }
              return [...prev, msg];
            });
            setTypingUser(null);
            supportSocket.emitRead(convId);
          }
          void fetchConversations();
        } else if (event === "message_delivered" || event === "message_read") {
          const convId = String(p.conversationId ?? "");
          if (convId === activeId) {
            const nextDelivery = event === "message_read" ? "READ" : "DELIVERED";
            setMessages((prev) =>
              prev.map((m) =>
                m.deliveryStatus === "READ" ? m : { ...m, deliveryStatus: nextDelivery }
              )
            );
          }
        } else if (event === "typing_indicator") {
          const convId = String(p.conversationId ?? "");
          if (convId === activeId) {
            if (p.isTyping) {
              setTypingUser(String(p.senderName || "Participant"));
            } else {
              setTypingUser(null);
            }
          }
        } else if (
          event === "conversation_updated" ||
          event === "conversation_assigned" ||
          event === "conversation_closed" ||
          event === "conversation_reopened"
        ) {
          void fetchConversations();
          if (String(p.conversationId ?? "") === activeId) {
            void fetchThread(activeId);
          }
        }
      },
    });
    return unsub;
  }, [activeId, actorMode, fetchConversations, fetchThread]);

  const handleTypingChange = (val: string) => {
    setComposerText(val);
    if (!activeId) return;
    supportSocket.emitTyping(activeId, true);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      supportSocket.emitTyping(activeId, false);
    }, 1800);
  };

  const handleSend = async () => {
    if (!activeId) return;
    const trimmed = composerText.trim();
    if (!trimmed && files.length === 0) return;

    setSending(true);
    setErrorBanner("");
    const clientMessageId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `msg-${Date.now()}-${Math.random().toString(16).slice(2)}`;

    try {
      if (files.length === 0) {
        const sockRes = await supportSocket.sendMessageAck(
          {
            conversationId: activeId,
            body: trimmed,
            clientMessageId,
            replyToMessageId: replyTo?.id,
            isInternal: isInternalMode,
          },
          actorMode
        );
        if (sockRes.ok && sockRes.message) {
          const msg = sockRes.message as SupportMessageRecord;
          setMessages((prev) =>
            prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
          );
        } else {
          const res = await supportRequest<{ message: SupportMessageRecord }>(
            `/support/conversations/${activeId}/messages`,
            {
              actor: actorMode,
              method: "POST",
              body: {
                body: trimmed,
                clientMessageId,
                replyToMessageId: replyTo?.id,
                isInternal: isInternalMode,
              },
            }
          );
          setMessages((prev) =>
            prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
          );
        }
      } else {
        const fd = new FormData();
        fd.append("body", trimmed);
        fd.append("clientMessageId", clientMessageId);
        if (replyTo?.id) fd.append("replyToMessageId", replyTo.id);
        if (isInternalMode) fd.append("isInternal", "true");
        files.forEach((f) => fd.append("attachments", f));
        setUploadPct(0);
        const res = await uploadSupportFormData<{ message: SupportMessageRecord }>(
          `/support/conversations/${activeId}/messages`,
          fd,
          { actor: actorMode, onProgress: setUploadPct }
        );
        setMessages((prev) =>
          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
        );
      }

      setComposerText("");
      setReplyTo(null);
      setFiles([]);
      setUploadPct(null);
      supportSocket.emitTyping(activeId, false);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to send message.");
      setUploadPct(null);
    } finally {
      setSending(false);
    }
  };

  const handleAssignConversation = async (staffId: string) => {
    if (!activeId || !staffId) return;
    try {
      await supportRequest(`/support/conversations/${activeId}/assign`, {
        actor: actorMode,
        method: "PATCH",
        body: { staffId },
      });
      await fetchThread(activeId);
      await fetchConversations();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Assignment failed.");
    }
  };

  const handleToggleClosed = async () => {
    if (!activeConv) return;
    const isClosed = activeConv.status === "CLOSED";
    try {
      await supportRequest(
        `/support/conversations/${activeConv.id}/${isClosed ? "reopen" : "close"}`,
        { actor: actorMode, method: "PATCH" }
      );
      await fetchThread(activeConv.id);
      await fetchConversations();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to update conversation state.");
    }
  };

  const sharedAttachments = useMemo(() => {
    const out: SupportAttachmentRecord[] = [];
    for (const m of messages) {
      if (m.attachments) out.push(...m.attachments);
    }
    return out;
  }, [messages]);

  const participantName = activeConv
    ? activeConv.participantRole === "CUSTOMER"
      ? `${activeConv.client?.firstName || ""} ${activeConv.client?.lastName || ""}`.trim() ||
        "Customer"
      : `${activeConv.vendor?.firstName || ""} ${activeConv.vendor?.lastName || ""}`.trim() ||
        "Vendor"
    : "";

  const messageMap = useMemo(() => {
    const m = new Map<string, SupportMessageRecord>();
    messages.forEach((msg) => m.set(msg.id, msg));
    return m;
  }, [messages]);

  return (
    <div className="grid h-[calc(100vh-7.5rem)] min-h-[560px] grid-cols-1 gap-3 lg:grid-cols-12">
      {/* LEFT COLUMN: Conversation List */}
      <section className="flex flex-col overflow-hidden rounded-2xl border border-[#132243]/10 bg-white lg:col-span-3">
        <div className="border-b border-slate-100 p-3 space-y-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search code, ticket, name..."
              className="w-full rounded-xl border border-slate-200 bg-[#132243]/[0.03] py-2 pr-3 pl-8 text-xs focus:border-[#2477FB] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(["active", "unassigned", "closed"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                  statusFilter === tab
                    ? "bg-[#132243] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {tab}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setUnreadOnly((u) => !u)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                unreadOnly
                  ? "bg-[#2477FB] text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Unread
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex gap-1">
              {(["ALL", "CUSTOMER", "VENDOR"] as const).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => setRoleFilter(role)}
                  className={`rounded-md px-2 py-0.5 font-semibold ${
                    roleFilter === role
                      ? "bg-[#76AFF7]/15 text-[#2477FB]"
                      : "text-slate-500 hover:text-[#132243]"
                  }`}
                >
                  {role === "ALL" ? "All" : role === "CUSTOMER" ? "Customers" : "Vendors"}
                </button>
              ))}
            </div>
            {actorMode === "support_staff" && (
              <label className="flex items-center gap-1 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scopeMine}
                  onChange={(e) => setScopeMine(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Mine
              </label>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {listLoading ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : conversations.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No conversations match the selected filters.
            </div>
          ) : (
            conversations.map((conv) => {
              const name =
                conv.participantRole === "CUSTOMER"
                  ? `${conv.client?.firstName || ""} ${conv.client?.lastName || ""}`.trim() ||
                    "Customer"
                  : `${conv.vendor?.firstName || ""} ${conv.vendor?.lastName || ""}`.trim() ||
                    "Vendor";
              const isSelected = conv.id === activeId;

              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setActiveId(conv.id)}
                  className={`w-full px-3.5 py-3 text-left transition ${
                    isSelected
                      ? "bg-[#76AFF7]/18 border-l-3 border-l-[#2477FB]"
                      : "hover:bg-[#76AFF7]/10"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-[#132243]">
                          {name}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                            conv.participantRole === "VENDOR"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-[#1CDEF7]/18 text-[#0E7490]"
                          }`}
                        >
                          {conv.participantRole === "VENDOR" ? "Vendor" : "Client"}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-[#2477FB]">
                        {conv.ticket?.ticketNumber || conv.conversationCode}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-[10px] text-slate-400">
                        {conv.lastMessageAt
                          ? new Date(conv.lastMessageAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : ""}
                      </span>
                      {conv.unreadBySupport > 0 && (
                        <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#2477FB] px-1 text-[10px] font-bold text-white">
                          {conv.unreadBySupport}
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 line-clamp-1 text-[11px] text-slate-500">
                    {conv.lastMessagePreview || conv.subject || "Conversation ready"}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* CENTER COLUMN: Active Thread */}
      <section className="flex flex-col overflow-hidden rounded-2xl border border-[#132243]/10 bg-white lg:col-span-6">
        {!activeConv ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <MessageSquare className="h-9 w-9 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              Select a conversation to begin
            </p>
            <p className="mt-1 text-xs text-slate-500">
              All replies, internal notes, and file evidence sync in real time via Socket.IO.
            </p>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-sm font-bold text-[#132243]">
                    {participantName}
                  </h2>
                  <StatusBadge status={activeConv.status} />
                  {activeConv.ticket?.isFinancialDispute && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      Financial Dispute
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">
                  {activeConv.ticket ? (
                    <Link
                      href={`${ticketBasePath}/${activeConv.ticket.id}`}
                      className="font-semibold text-[#2477FB] hover:underline"
                    >
                      {activeConv.ticket.ticketNumber}: {activeConv.ticket.title}
                    </Link>
                  ) : (
                    activeConv.conversationCode
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {canAssign && assignableStaff.length > 0 && (
                  <select
                    value={activeConv.assignedStaffId || ""}
                    onChange={(e) => void handleAssignConversation(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-[#132243]/[0.03] px-2.5 py-1.5 text-xs font-medium text-slate-700"
                  >
                    <option value="">Unassigned</option>
                    {assignableStaff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.staffCode})
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => void handleToggleClosed()}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#76AFF7]/10"
                >
                  {activeConv.status === "CLOSED" ? "Reopen" : "Close Chat"}
                </button>
                <button
                  type="button"
                  onClick={() => setRightDrawerOpen((d) => !d)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-600 lg:hidden"
                  title="Context Drawer"
                >
                  <Info className="h-4 w-4" />
                </button>
              </div>
            </div>

            {errorBanner && (
              <div className="flex items-center justify-between border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
                <span>{errorBanner}</span>
                <button type="button" onClick={() => setErrorBanner("")}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Messages Scroll Area */}
            <div className="flex-1 overflow-y-auto bg-[#132243]/[0.025] p-4 space-y-3">
              {hasMore && (
                <div className="text-center">
                  <button
                    type="button"
                    disabled={loadingOlder}
                    onClick={() =>
                      messages[0] && void fetchThread(activeConv.id, messages[0].createdAt)
                    }
                    className="rounded-full border border-slate-200 bg-white px-3.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-[#76AFF7]/10 disabled:opacity-50"
                  >
                    {loadingOlder ? "Loading..." : "Load earlier messages"}
                  </button>
                </div>
              )}

              {threadLoading ? (
                <div className="space-y-3 py-8">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-14 animate-pulse rounded-2xl bg-slate-200/70" />
                  ))}
                </div>
              ) : (
                messages.map((msg) => {
                  const isStaff =
                    msg.senderType === "SUPPORT_STAFF" ||
                    msg.senderType === "SUPER_ADMIN";
                  const isSystem = msg.senderType === "SYSTEM";
                  const quoted = msg.replyToMessageId
                    ? messageMap.get(msg.replyToMessageId)
                    : undefined;

                  if (isSystem) {
                    return (
                      <div key={msg.id} className="text-center py-1">
                        <span className="inline-block rounded-full bg-slate-200/70 px-3 py-1 text-[11px] font-medium text-slate-600">
                          {msg.body}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={msg.id}
                      className={`group flex flex-col ${
                        msg.isInternal
                          ? "items-stretch"
                          : isStaff
                            ? "items-end"
                            : "items-start"
                      }`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs shadow-2xs ${
                          msg.isInternal
                            ? "max-w-full border border-amber-300 bg-amber-50/80 text-amber-950"
                            : isStaff
                              ? "bg-[#132243] text-white"
                              : "border border-slate-200 bg-white text-[#132243]/90"
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-3 text-[10px] opacity-80">
                          <span className="font-semibold">
                            {msg.isInternal && (
                              <span className="mr-1.5 inline-flex items-center gap-0.5 rounded bg-amber-200 px-1.5 py-0.5 text-[9px] font-bold text-amber-900">
                                <Lock className="h-2.5 w-2.5" />
                                INTERNAL NOTE
                              </span>
                            )}
                            {msg.senderName}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span>
                              {new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                            <button
                              type="button"
                              onClick={() => setReplyTo(msg)}
                              className="opacity-0 group-hover:opacity-100 transition"
                              title="Reply to message"
                            >
                              <Reply className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        {quoted && (
                          <div className="mb-1.5 rounded-lg border-l-2 border-[#76AFF7]/60 bg-black/10 px-2.5 py-1 text-[11px] opacity-85">
                            <p className="font-semibold">{quoted.senderName}</p>
                            <p className="line-clamp-1">{quoted.body}</p>
                          </div>
                        )}

                        {msg.body && (
                          <p className="whitespace-pre-wrap leading-relaxed">
                            {msg.body}
                          </p>
                        )}

                        {msg.attachments && msg.attachments.length > 0 && (
                          <AttachmentChipList
                            attachments={msg.attachments}
                            actor={actorMode}
                            compact
                          />
                        )}
                      </div>

                      {isStaff && !msg.isInternal && (
                        <span className="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                          {msg.deliveryStatus === "READ" ? (
                            <>
                              <CheckCheck className="h-3 w-3 text-[#2477FB]" /> Read
                            </>
                          ) : msg.deliveryStatus === "DELIVERED" ? (
                            <>
                              <CheckCheck className="h-3 w-3" /> Delivered
                            </>
                          ) : (
                            <>
                              <Check className="h-3 w-3" /> Sent
                            </>
                          )}
                        </span>
                      )}
                    </div>
                  );
                })
              )}

              {typingUser && (
                <p className="text-[11px] italic text-slate-500">
                  {typingUser} is typing...
                </p>
              )}
              <div ref={endRef} />
            </div>

            {/* Composer */}
            <div className="border-t border-slate-100 bg-white p-3 space-y-2">
              {replyTo && (
                <div className="flex items-center justify-between rounded-xl border border-[#76AFF7]/60 bg-[#76AFF7]/18 px-3 py-1.5 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-[#132243]">
                      Replying to {replyTo.senderName}:
                    </span>{" "}
                    <span className="truncate text-[#2477FB]">{replyTo.body}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="text-[#2477FB] hover:text-[#132243]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {files.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {files.map((f, idx) => (
                    <span
                      key={`${f.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-[#132243]/[0.03] px-2.5 py-1 text-[11px] font-medium text-slate-700"
                    >
                      <FileUp className="h-3 w-3 text-[#2477FB]" />
                      {f.name}
                      <button
                        type="button"
                        onClick={() =>
                          setFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <X className="h-3 w-3 text-slate-400 hover:text-rose-600" />
                      </button>
                    </span>
                  ))}
                  {uploadPct !== null && (
                    <span className="text-[11px] font-semibold text-[#2477FB]">
                      Uploading {uploadPct}%
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                {canInternalNote ? (
                  <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setIsInternalMode(false)}
                      className={`rounded-lg px-2.5 py-1 transition ${
                        !isInternalMode
                          ? "bg-white text-[#132243] shadow-2xs"
                          : "text-slate-600"
                      }`}
                    >
                      Public Reply
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsInternalMode(true)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition ${
                        isInternalMode
                          ? "bg-amber-500 text-white shadow-2xs"
                          : "text-slate-600"
                      }`}
                    >
                      <Lock className="h-3 w-3" /> Internal Note
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    Press Enter to send • Shift+Enter for new line
                  </span>
                )}
              </div>

              <div className="flex items-end gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp,.pdf,.mp4"
                  onChange={(e) => {
                    const selected = Array.from(e.target.files || []).slice(0, 5);
                    if (selected.length > 0) setFiles((prev) => [...prev, ...selected].slice(0, 5));
                    e.target.value = "";
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-[#76AFF7]/10"
                  title="Attach receipt, screenshot, PDF or video"
                >
                  <Paperclip className="h-4 w-4" />
                </button>
                <textarea
                  rows={2}
                  value={composerText}
                  onChange={(e) => handleTypingChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={
                    isInternalMode
                      ? "Write internal investigation note (hidden from user)..."
                      : "Write a response to requester..."
                  }
                  className={`flex-1 resize-none rounded-xl border px-3 py-2 text-xs focus:outline-none ${
                    isInternalMode
                      ? "border-amber-300 bg-amber-50/40 focus:border-amber-500"
                      : "border-slate-200 bg-[#132243]/[0.025] focus:border-[#2477FB] focus:bg-white"
                  }`}
                />
                <button
                  type="button"
                  disabled={sending || (!composerText.trim() && files.length === 0)}
                  onClick={() => void handleSend()}
                  className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white disabled:opacity-50 ${
                    isInternalMode
                      ? "bg-amber-600 hover:bg-amber-700"
                      : "bg-[#132243] hover:bg-[#1D3566]"
                  }`}
                >
                  <Send className="h-3.5 w-3.5" />
                  {sending ? "Sending" : "Send"}
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* RIGHT COLUMN: Profile, Orders, Financial Context & Attachments */}
      <aside
        className={`${
          rightDrawerOpen
            ? "fixed inset-y-4 right-4 z-40 w-80 shadow-2xl"
            : "hidden lg:flex lg:col-span-3"
        } flex-col overflow-hidden rounded-2xl border border-[#132243]/10 bg-white`}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Account &amp; Context
          </h3>
          {rightDrawerOpen && (
            <button
              type="button"
              onClick={() => setRightDrawerOpen(false)}
              className="rounded p-1 text-slate-500 lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {!activeConv ? (
            <p className="text-slate-400">Open a conversation to inspect profile &amp; orders.</p>
          ) : (
            <>
              {/* Account Summary */}
              <div className="rounded-xl border border-slate-200/80 bg-[#132243]/[0.025] p-3 space-y-1.5">
                <p className="font-bold text-[#132243]">{participantName}</p>
                <p className="text-[11px] text-slate-600">
                  {activeConv.participantRole === "CUSTOMER"
                    ? activeConv.client?.email
                    : activeConv.vendor?.email}
                </p>
                <p className="text-[11px] text-slate-600">
                  {activeConv.participantRole === "CUSTOMER"
                    ? activeConv.client?.mobile
                    : activeConv.vendor?.mobileNumber}
                </p>

                {activeConv.participantRole === "CUSTOMER" && activeConv.client && (
                  <div className="mt-2 flex items-center justify-between border-t border-slate-200/60 pt-2">
                    <span className="text-slate-500">Wallet Balance</span>
                    <span className="font-bold tabular-nums text-emerald-700">
                      {formatINR(activeConv.client.balance)}
                    </span>
                  </div>
                )}

                {activeConv.participantRole === "VENDOR" && activeConv.vendor && (
                  <div className="mt-2 space-y-1 border-t border-slate-200/60 pt-2">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Tier</span>
                      <span className="font-semibold text-[#2477FB]">
                        {activeConv.vendor.currentTierDisplayName || "Bronze"}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">KYC</span>
                      <StatusBadge status={activeConv.vendor.verificationStatus} />
                    </div>
                  </div>
                )}

                <div className="pt-2">
                  {activeConv.participantRole === "VENDOR" && activeConv.vendorId ? (
                    <Link
                      href={`${vendorBasePath}?vendorId=${activeConv.vendorId}`}
                      className="inline-flex text-[11px] font-semibold text-[#2477FB] hover:underline"
                    >
                      Open Full Vendor History →
                    </Link>
                  ) : activeConv.clientId ? (
                    <Link
                      href={`${customerBasePath}?clientId=${activeConv.clientId}`}
                      className="inline-flex text-[11px] font-semibold text-[#2477FB] hover:underline"
                    >
                      Open Customer Profile →
                    </Link>
                  ) : null}
                </div>
              </div>

              {/* Linked Ticket Details */}
              {activeConv.ticket && (
                <div className="rounded-xl border border-slate-200/80 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#132243]">
                      {activeConv.ticket.ticketNumber}
                    </span>
                    <StatusBadge status={activeConv.ticket.priority} />
                  </div>
                  <p className="font-medium text-slate-700">{activeConv.ticket.title}</p>
                  <div className="flex items-center justify-between pt-1">
                    <StatusBadge status={activeConv.ticket.status} />
                    <Link
                      href={`${ticketBasePath}/${activeConv.ticket.id}`}
                      className="text-[11px] font-semibold text-[#2477FB] hover:underline"
                    >
                      Open Ticket Detail →
                    </Link>
                  </div>
                </div>
              )}

              {/* Recent Financial Items */}
              {contextData.recentOrders && contextData.recentOrders.length > 0 && (
                <div>
                  <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Recent Orders
                  </h4>
                  <div className="space-y-1.5">
                    {contextData.recentOrders.slice(0, 4).map((o) => (
                      <div
                        key={o.id}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-[#132243]/[0.03] px-2.5 py-2"
                      >
                        <div>
                          <p className="font-mono text-[11px] font-semibold text-[#132243]/90">
                            {o.transactionId || o.id.slice(0, 8)}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {formatDateTime(o.createdAt)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold tabular-nums text-[#132243]">
                            {formatINR(o.requestedAmount)}
                          </p>
                          <StatusBadge status={o.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {contextData.recentTopUps && contextData.recentTopUps.length > 0 && (
                <div>
                  <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Recent Top-Ups
                  </h4>
                  <div className="space-y-1.5">
                    {contextData.recentTopUps.slice(0, 4).map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-[#132243]/[0.03] px-2.5 py-2"
                      >
                        <div>
                          <p className="font-mono text-[11px] font-semibold text-[#132243]/90">
                            {t.topUpId || t.id.slice(0, 8)}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {formatDateTime(t.createdAt)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold tabular-nums text-[#132243]">
                            {formatINR(t.requestedAmount)}
                          </p>
                          <StatusBadge status={t.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {contextData.recentWithdrawals &&
                contextData.recentWithdrawals.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Recent Withdrawals
                    </h4>
                    <div className="space-y-1.5">
                      {contextData.recentWithdrawals.slice(0, 4).map((w) => (
                        <div
                          key={w.id}
                          className="flex items-center justify-between rounded-xl border border-slate-100 bg-[#132243]/[0.03] px-2.5 py-2"
                        >
                          <div>
                            <p className="font-mono text-[11px] font-semibold text-[#132243]/90">
                              {w.withdrawalId || w.id.slice(0, 8)}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {formatDateTime(w.createdAt)}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-bold tabular-nums text-[#132243]">
                              {formatINR(w.amount)}
                            </p>
                            <StatusBadge status={w.status} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Shared Attachments */}
              {sharedAttachments.length > 0 && (
                <div>
                  <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Evidence &amp; Files ({sharedAttachments.length})
                  </h4>
                  <AttachmentChipList
                    attachments={sharedAttachments}
                    actor={actorMode}
                    compact
                  />
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
