"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { MessageSquare, Search, ShieldCheck, Store } from "lucide-react";
import { formatDateTime, formatINR } from "@/lib/apiClient";
import { supportRequest } from "@/lib/supportClient";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type {
  FinancialAuditLogRecord,
  SupportActorMode,
  VendorActivityLogRecord,
} from "@/types/support";

interface VendorListItem {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber: string;
  verificationStatus: string;
  currentTierDisplayName?: string | null;
  isActive: boolean;
  financialWallet?: {
    balance: number;
    lockedBalance: number;
    commissionBalance: number;
  } | null;
}

interface VendorSupportProfile {
  vendor: VendorListItem & {
    effectiveCommissionRate: number;
    silverVAchievementCount: number;
    isWithdrawalEligible: boolean;
    bankAccounts: Array<{
      id: string;
      bankName: string;
      accountNumber: string;
      ifscCode: string;
      isDefault: boolean;
    }>;
    wallets: Array<{
      id: string;
      walletName: string;
      walletId: string;
      isDefault: boolean;
    }>;
  };
  topUps: Array<{
    id: string;
    topUpId: string;
    requestedAmount: number;
    status: string;
    createdAt: string;
  }>;
  withdrawals: Array<{
    id: string;
    withdrawalId: string;
    amount: number;
    status: string;
    createdAt: string;
  }>;
  activityLogs: VendorActivityLogRecord[];
  financialAuditLogs: FinancialAuditLogRecord[];
  combinedTimeline: Array<{
    id: string;
    timestamp: string;
    source: string;
    eventType: string;
    summary: string;
    actorRole: string;
    actorName?: string | null;
  }>;
}

export function VendorSupportDirectoryView({
  actorMode = "support_staff",
  chatBasePath = "/support-dashboard/live-chat",
}: {
  actorMode?: SupportActorMode;
  chatBasePath?: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const initialVendorId = params.get("vendorId") || "";

  const [vendors, setVendors] = useState<VendorListItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const [selectedId, setSelectedId] = useState(initialVendorId);
  const [profile, setProfile] = useState<VendorSupportProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [tab, setTab] = useState<"timeline" | "financial" | "banks">("timeline");

  const loadVendors = useCallback(async () => {
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : "";
      const data = await supportRequest<{ vendors: VendorListItem[] }>(
        `/support/vendors${qs}`,
        { actor: actorMode }
      );
      setVendors(data.vendors);
      if (!selectedId && data.vendors.length > 0) {
        setSelectedId(initialVendorId || data.vendors[0].id);
      }
      setErrorMsg("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load vendors.");
    } finally {
      setLoading(false);
    }
  }, [actorMode, initialVendorId, search, selectedId]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadVendors();
    }, 0);
    return () => clearTimeout(t);
  }, [loadVendors]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    const fetchProfile = async () => {
      setProfileLoading(true);
      try {
        const res = await supportRequest<VendorSupportProfile>(
          `/support/vendors/${selectedId}`,
          { actor: actorMode }
        );
        if (active) setProfile(res);
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : "Access restricted.");
        }
      } finally {
        if (active) setProfileLoading(false);
      }
    };
    void fetchProfile();
    return () => {
      active = false;
    };
  }, [actorMode, selectedId]);

  const startVendorChat = async (vendorId: string) => {
    try {
      const res = await supportRequest<{ conversation: { id: string } }>(
        "/support/conversations/start",
        {
          actor: actorMode,
          method: "POST",
          body: { participantRole: "VENDOR", vendorId },
        }
      );
      router.push(`${chatBasePath}?conversationId=${res.conversation.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Cannot start vendor chat.");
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
                placeholder="Search vendor name, email, mobile..."
                className="w-full rounded-xl border border-slate-200 bg-[#132243]/[0.03] py-2 pr-3 pl-8 text-xs focus:border-[#2477FB] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-[72vh] divide-y divide-slate-100 overflow-y-auto">
            {loading ? (
              <p className="p-6 text-center text-xs text-slate-400">Loading vendors...</p>
            ) : vendors.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">No vendors found.</p>
            ) : (
              vendors.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedId(v.id)}
                  className={`w-full px-4 py-3 text-left transition ${
                    selectedId === v.id
                      ? "bg-[#76AFF7]/18 border-l-3 border-l-[#2477FB]"
                      : "hover:bg-[#76AFF7]/10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-bold text-[#132243]">
                      {v.firstName} {v.lastName}
                    </p>
                    <StatusBadge status={v.verificationStatus} />
                  </div>
                  <p className="truncate text-[11px] text-slate-500">{v.email}</p>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                    <span>{v.currentTierDisplayName || "Bronze Tier"}</span>
                    <span className="font-semibold text-slate-700">
                      Bal: {formatINR(v.financialWallet?.balance)}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-[#132243]/10 bg-white p-5 lg:col-span-8">
          {profileLoading || !profile ? (
            <div className="flex h-64 items-center justify-center text-xs text-slate-400">
              {profileLoading
                ? "Loading chronological vendor history..."
                : "Select a vendor to inspect profile, activity logs, and financial records."}
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                    <Store className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-[#132243]">
                        {profile.vendor.firstName} {profile.vendor.lastName}
                      </h2>
                      <StatusBadge status={profile.vendor.verificationStatus} />
                      <StatusBadge
                        status={profile.vendor.isActive ? "active" : "inactive"}
                      />
                    </div>
                    <p className="text-slate-600">
                      {profile.vendor.email} • {profile.vendor.mobileNumber}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Tier: <strong>{profile.vendor.currentTierDisplayName}</strong> (
                      {profile.vendor.effectiveCommissionRate}%) • Silver V Count:{" "}
                      {profile.vendor.silverVAchievementCount}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void startVendorChat(profile.vendor.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D3566]"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Chat with Vendor
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-100 bg-[#132243]/[0.025] p-3">
                <div>
                  <span className="text-[11px] text-slate-500">Wallet Balance</span>
                  <p className="mt-0.5 text-sm font-bold tabular-nums text-[#132243]">
                    {formatINR(profile.vendor.financialWallet?.balance)}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500">Locked Escrow</span>
                  <p className="mt-0.5 text-sm font-bold tabular-nums text-amber-700">
                    {formatINR(profile.vendor.financialWallet?.lockedBalance)}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500">Commission Earned</span>
                  <p className="mt-0.5 text-sm font-bold tabular-nums text-emerald-700">
                    {formatINR(profile.vendor.financialWallet?.commissionBalance)}
                  </p>
                </div>
              </div>

              <div className="flex gap-1.5 border-b border-slate-100 pb-2">
                {(
                  [
                    {
                      id: "timeline",
                      label: `Combined Timeline (${profile.combinedTimeline.length})`,
                    },
                    {
                      id: "financial",
                      label: `Top-Ups & Withdrawals (${
                        profile.topUps.length + profile.withdrawals.length
                      })`,
                    },
                    {
                      id: "banks",
                      label: `Banks & Wallets (${
                        profile.vendor.bankAccounts.length + profile.vendor.wallets.length
                      })`,
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      tab === t.id
                        ? "bg-[#132243] text-white"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {tab === "timeline" && (
                <div className="max-h-[45vh] space-y-2 overflow-y-auto pr-1">
                  {profile.combinedTimeline.map((evt) => (
                    <div
                      key={evt.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-[#132243]/[0.025] p-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              evt.source === "FINANCIAL"
                                ? "bg-emerald-100 text-emerald-800"
                                : evt.source === "SUPPORT"
                                  ? "bg-[#76AFF7]/25 text-[#2477FB]"
                                  : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {evt.source}
                          </span>
                          <span className="font-semibold text-[#132243]">
                            {evt.eventType}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-700">{evt.summary}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Actor: {evt.actorName || evt.actorRole}
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] text-slate-400">
                        {formatDateTime(evt.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {tab === "financial" && (
                <div className="space-y-4">
                  <div>
                    <h4 className="mb-2 text-[11px] font-bold uppercase text-slate-500">
                      Top-Ups
                    </h4>
                    <div className="space-y-1.5">
                      {profile.topUps.map((tp) => (
                        <div
                          key={tp.id}
                          className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2"
                        >
                          <span className="font-mono font-semibold text-[#132243]/90">
                            {tp.topUpId}
                          </span>
                          <span className="font-bold tabular-nums">
                            {formatINR(tp.requestedAmount)}
                          </span>
                          <StatusBadge status={tp.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h4 className="mb-2 text-[11px] font-bold uppercase text-slate-500">
                      Withdrawals
                    </h4>
                    <div className="space-y-1.5">
                      {profile.withdrawals.map((w) => (
                        <div
                          key={w.id}
                          className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2"
                        >
                          <span className="font-mono font-semibold text-[#132243]/90">
                            {w.withdrawalId}
                          </span>
                          <span className="font-bold tabular-nums">
                            {formatINR(w.amount)}
                          </span>
                          <StatusBadge status={w.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {tab === "banks" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {profile.vendor.bankAccounts.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-xl border border-slate-200 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#132243]">{b.bankName}</span>
                        {b.isDefault && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700">
                            <ShieldCheck className="h-3 w-3" /> Default
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-slate-600">{b.accountNumber}</p>
                      <p className="font-mono text-[11px] text-slate-400">
                        IFSC: {b.ifscCode}
                      </p>
                    </div>
                  ))}
                  {profile.vendor.wallets.map((w) => (
                    <div
                      key={w.id}
                      className="rounded-xl border border-slate-200 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#132243]">{w.walletName}</span>
                        {w.isDefault && (
                          <span className="text-[10px] font-bold text-emerald-700">
                            Default
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-slate-600">{w.walletId}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
