"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { MessageSquare, Search, User } from "lucide-react";
import { formatDateTime, formatINR } from "@/lib/apiClient";
import { supportRequest } from "@/lib/supportClient";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { SupportTicketRecord } from "@/types/support";

interface CustomerSummary {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  mobile: string;
  businessType?: string | null;
  status: string;
  balance: number;
  createdAt: string;
  _count?: { supportTickets: number; transactions: number };
}

interface CustomerDetailResponse {
  customer: CustomerSummary & {
    whatsappNumber?: string | null;
    platformUrl?: string | null;
    isVerified?: boolean;
  };
  tickets: SupportTicketRecord[];
  orders: Array<{
    id: string;
    transactionId: string;
    requestedAmount: number;
    status: string;
    paymentMethod: string;
    createdAt: string;
    vendor?: { firstName: string; lastName: string; email: string } | null;
  }>;
  withdrawals: Array<{
    id: string;
    withdrawalId: string;
    amount: number;
    status: string;
    createdAt: string;
  }>;
}

function CustomersInner() {
  const router = useRouter();
  const params = useSearchParams();
  const initialClientId = params.get("clientId") || "";

  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const [selectedId, setSelectedId] = useState(initialClientId);
  const [detail, setDetail] = useState<CustomerDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      const data = await supportRequest<{ customers: CustomerSummary[] }>(
        `/support/customers${qs}`,
        { actor: "support_staff" }
      );
      setCustomers(data.customers);
      if (!selectedId && data.customers.length > 0) {
        setSelectedId(initialClientId || data.customers[0].id);
      }
      setErrorMsg("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load customers.");
    } finally {
      setLoading(false);
    }
  }, [initialClientId, search, selectedId]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadList();
    }, 0);
    return () => clearTimeout(t);
  }, [loadList]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    const t = setTimeout(() => {
      if (!active) return;
      setDetailLoading(true);
      supportRequest<CustomerDetailResponse>(`/support/customers/${selectedId}`, {
        actor: "support_staff",
      })
        .then((res) => {
          if (active) setDetail(res);
        })
        .catch((err) => {
          if (active) {
            setErrorMsg(err instanceof Error ? err.message : "Access denied.");
          }
        })
        .finally(() => {
          if (active) setDetailLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [selectedId]);

  const startLiveChat = async (clientId: string) => {
    try {
      const res = await supportRequest<{ conversation: { id: string } }>(
        "/support/conversations/start",
        {
          actor: "support_staff",
          method: "POST",
          body: { participantRole: "CUSTOMER", clientId },
        }
      );
      router.push(`/support-dashboard/live-chat?conversationId=${res.conversation.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Cannot start customer chat.");
    }
  };

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#132243]/10 bg-white lg:col-span-4 overflow-hidden">
          <div className="border-b border-slate-100 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer name, email, mobile..."
                className="w-full rounded-xl border border-slate-200 bg-[#132243]/[0.03] py-2 pr-3 pl-8 text-xs focus:border-[#2477FB] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
            {loading ? (
              <p className="p-6 text-center text-xs text-slate-400">Loading...</p>
            ) : customers.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">
                No customers found.
              </p>
            ) : (
              customers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full px-4 py-3 text-left transition ${
                    selectedId === c.id
                      ? "bg-[#76AFF7]/18 border-l-3 border-l-[#2477FB]"
                      : "hover:bg-[#76AFF7]/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-bold text-[#132243]">
                      {c.firstName} {c.lastName}
                    </p>
                    <span className="font-bold tabular-nums text-xs text-emerald-700">
                      {formatINR(c.balance)}
                    </span>
                  </div>
                  <p className="truncate text-[11px] text-slate-500">{c.email}</p>
                  <p className="mt-1 text-[10px] text-slate-400">
                    {c._count?.transactions ?? 0} orders • {c._count?.supportTickets ?? 0} tickets
                  </p>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-[#132243]/10 bg-white p-5 lg:col-span-8">
          {detailLoading || !detail ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-400">
              {detailLoading ? "Loading customer profile..." : "Select a customer record."}
            </div>
          ) : (
            <div className="space-y-5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                    <User className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-[#132243]">
                        {detail.customer.firstName} {detail.customer.lastName}
                      </h2>
                      <StatusBadge status={detail.customer.status} />
                    </div>
                    <p className="text-slate-600">
                      {detail.customer.email} • {detail.customer.mobile}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Balance: <strong className="text-emerald-700">{formatINR(detail.customer.balance)}</strong> • Joined {formatDateTime(detail.customer.createdAt)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void startLiveChat(detail.customer.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D3566]"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Start Live Chat
                </button>
              </div>

              <div>
                <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Recent Customer Orders ({detail.orders.length})
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-100">
                  <table className="w-full text-left">
                    <thead className="bg-[#132243]/[0.03] text-[11px] font-bold text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Order Ref</th>
                        <th className="px-3 py-2">Amount</th>
                        <th className="px-3 py-2">Method</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detail.orders.map((o) => (
                        <tr key={o.id}>
                          <td className="px-3 py-2 font-mono font-semibold text-[#132243]/90">
                            {o.transactionId}
                          </td>
                          <td className="px-3 py-2 font-bold tabular-nums">
                            {formatINR(o.requestedAmount)}
                          </td>
                          <td className="px-3 py-2 uppercase">{o.paymentMethod}</td>
                          <td className="px-3 py-2">
                            <StatusBadge status={o.status} />
                          </td>
                          <td className="px-3 py-2 text-slate-500">
                            {formatDateTime(o.createdAt)}
                          </td>
                        </tr>
                      ))}
                      {detail.orders.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-3 py-4 text-center text-slate-400">
                            No orders or hidden by RBAC permission.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Support Tickets ({detail.tickets.length})
                </h3>
                <div className="space-y-2">
                  {detail.tickets.map((t) => (
                    <a
                      key={t.id}
                      href={`/support-dashboard/tickets/${t.id}`}
                      className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2.5 hover:bg-[#76AFF7]/10"
                    >
                      <div>
                        <span className="font-mono font-bold text-[#2477FB]">
                          {t.ticketNumber}
                        </span>{" "}
                        <span className="font-medium text-[#132243]/90">{t.title}</span>
                      </div>
                      <StatusBadge status={t.status} />
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SupportCustomersPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-slate-500">Loading customers...</div>}>
      <CustomersInner />
    </Suspense>
  );
}
