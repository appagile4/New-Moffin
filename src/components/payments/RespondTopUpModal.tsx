"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Coins,
  Globe2,
  Landmark,
  Loader2,
  Search,
  Split,
  Wallet,
  X,
} from "lucide-react";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { apiRequest, formatINR } from "@/lib/apiClient";
import type { PaymentDestinationRecord, TopUpRequestRecord } from "@/types/api";

interface RespondTopUpModalProps {
  topUp: TopUpRequestRecord;
  mutating: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    id: string;
    selectedDestinationIds: string[];
    approvedAmount: number;
    destinationAllocations?: Array<{ destinationId: string; amount: number }>;
    adminMessage?: string;
  }) => Promise<void>;
}

const isoToFlag = (iso?: string | null): string => {
  if (!iso || iso.length !== 2) return "";
  const upper = iso.toUpperCase();
  return String.fromCodePoint(
    0x1f1e6 + upper.charCodeAt(0) - 65,
    0x1f1e6 + upper.charCodeAt(1) - 65
  );
};

export function RespondTopUpModal({
  topUp,
  mutating,
  onClose,
  onSubmit,
}: RespondTopUpModalProps) {
  const vendorCountryIso = (
    topUp.countryIso ||
    topUp.vendor?.countryIso ||
    ""
  ).toUpperCase();
  const vendorCountryName =
    topUp.countryName || topUp.vendor?.countryName || "";
  const vendorCountryCode =
    topUp.countryCode || topUp.vendor?.countryCode || "";
  const preferredMethod = (topUp.preferredPaymentMethod || "both").toLowerCase();

  const requestedIdSet = useMemo(() => {
    const ids = new Set<string>();
    if (Array.isArray(topUp.requestedDestinationIds)) {
      topUp.requestedDestinationIds.forEach((item) => {
        if (typeof item === "string") ids.add(item);
      });
    }
    if (Array.isArray(topUp.requestedDestinationsSnapshot)) {
      topUp.requestedDestinationsSnapshot.forEach((snap) => {
        const raw = snap.id ?? snap._id ?? snap.destinationId;
        if (typeof raw === "string") ids.add(raw);
      });
    }
    return ids;
  }, [topUp.requestedDestinationIds, topUp.requestedDestinationsSnapshot]);

  const [scopeToCountry, setScopeToCountry] = useState(Boolean(vendorCountryIso));
  const [typeFilter, setTypeFilter] = useState<"all" | "bank" | "wallet">(
    preferredMethod === "bank" || preferredMethod === "wallet"
      ? preferredMethod
      : "all"
  );
  const [search, setSearch] = useState("");
  const [destinations, setDestinations] = useState<PaymentDestinationRecord[]>([]);
  const [loadingDest, setLoadingDest] = useState(true);
  const [destError, setDestError] = useState<string | null>(null);

  const [approvedAmount, setApprovedAmount] = useState<string>(
    String(topUp.requestedAmount || 0)
  );
  const [splitMode, setSplitMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [splitAmounts, setSplitAmounts] = useState<Record<string, string>>({});
  const [hasManualSplit, setHasManualSplit] = useState(false);
  const [adminMessage, setAdminMessage] = useState("");
  const initializedPreselectRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const fetchScopedDestinations = async () => {
      setLoadingDest(true);
      setDestError(null);
      try {
        const qs = new URLSearchParams({ isActive: "true", limit: "200" });
        if (scopeToCountry && vendorCountryIso) {
          qs.set("countryIso", vendorCountryIso);
        }
        const res = await apiRequest<{
          destinations: PaymentDestinationRecord[];
        }>(`/admin/payment-destinations?${qs.toString()}`, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;
        const rows = res.destinations || [];
        setDestinations(rows);
        if (!initializedPreselectRef.current && requestedIdSet.size > 0) {
          const validPreselected = rows
            .filter((d) => requestedIdSet.has(d.id))
            .map((d) => d.id);
          if (validPreselected.length > 0) {
            initializedPreselectRef.current = true;
            setSelectedIds(validPreselected);
          }
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setDestError(
          err instanceof Error
            ? err.message
            : "Failed to load active company payment destinations."
        );
      } finally {
        if (!controller.signal.aborted) setLoadingDest(false);
      }
    };

    void fetchScopedDestinations();
    return () => {
      controller.abort();
    };
  }, [scopeToCountry, vendorCountryIso, requestedIdSet]);

  const numericApproved = Math.max(0, Number(approvedAmount) || 0);
  const deferredSearch = useDeferredValue(search);

  const visibleDestinations = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return destinations
      .filter((d) => {
        if (typeFilter !== "all" && d.type !== typeFilter) return false;
        if (!q) return true;
        return [
          d.name,
          d.bankName,
          d.accountNumber,
          d.ifscCode,
          d.walletName,
          d.walletId,
          d.countryName,
          d.countryIso,
        ]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(q));
      })
      .sort((a, b) => {
        const aReq = requestedIdSet.has(a.id) ? 0 : 1;
        const bReq = requestedIdSet.has(b.id) ? 0 : 1;
        if (aReq !== bReq) return aReq - bReq;
        const aFit =
          numericApproved >= a.minAmount && numericApproved <= a.maxAmount ? 0 : 1;
        const bFit =
          numericApproved >= b.minAmount && numericApproved <= b.maxAmount ? 0 : 1;
        return aFit - bFit;
      });
  }, [destinations, typeFilter, deferredSearch, requestedIdSet, numericApproved]);

  const splitSummary = useMemo(() => {
    let allocated = 0;
    let positiveCount = 0;
    for (const id of selectedIds) {
      const val = Number(splitAmounts[id] ?? 0);
      if (Number.isFinite(val) && val > 0) {
        positiveCount += 1;
        allocated += val;
      }
    }
    allocated = Math.round(allocated * 100) / 100;
    const diff = Math.round((numericApproved - allocated) * 100) / 100;
    const isBalanced =
      selectedIds.length > 0 &&
      positiveCount === selectedIds.length &&
      numericApproved > 0 &&
      Math.abs(diff) <= 0.01;
    return { allocated, diff, isBalanced, positiveCount };
  }, [selectedIds, splitAmounts, numericApproved]);

  const applyEqualSplit = (ids: string[], target: number) => {
    if (ids.length === 0 || target <= 0) {
      setSplitAmounts({});
      return;
    }
    const totalPaise = Math.round(target * 100);
    const basePaise = Math.floor(totalPaise / ids.length);
    let remainder = totalPaise - basePaise * ids.length;
    const next: Record<string, string> = {};
    for (const id of ids) {
      const share = basePaise + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder -= 1;
      next[id] = String(share / 100);
    }
    setSplitAmounts(next);
  };

  const toggleDestination = (id: string) => {
    const exists = selectedIds.includes(id);
    const next = exists
      ? selectedIds.filter((item) => item !== id)
      : [...selectedIds, id];
    setSelectedIds(next);
    setHasManualSplit(false);
    if (splitMode) {
      applyEqualSplit(next, numericApproved);
    }
  };

  const handleToggleSplitMode = (enabled: boolean) => {
    setSplitMode(enabled);
    setHasManualSplit(false);
    if (enabled && selectedIds.length > 0) {
      applyEqualSplit(selectedIds, numericApproved);
    }
  };

  const handleSplitAmountChange = (id: string, value: string) => {
    setHasManualSplit(true);
    setSplitAmounts((prev) => ({ ...prev, [id]: value }));
    const num = Number(value);
    if (Number.isFinite(num) && num > 0 && !selectedIds.includes(id)) {
      setSelectedIds((prev) => [...prev, id]);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0 || numericApproved <= 0) return;

    const destinationAllocations = splitMode
      ? selectedIds.map((id) => ({
          destinationId: id,
          amount: Math.round((Number(splitAmounts[id] ?? 0) || 0) * 100) / 100,
        }))
      : undefined;

    await onSubmit({
      id: topUp.id,
      selectedDestinationIds: selectedIds,
      approvedAmount: numericApproved,
      ...(destinationAllocations ? { destinationAllocations } : {}),
      adminMessage: adminMessage.trim() || undefined,
    });
  };

  const vendorLinkedBanks =
    Array.isArray(topUp.vendorBankDetails) && topUp.vendorBankDetails.length > 0
      ? topUp.vendorBankDetails
      : topUp.vendor?.bankAccounts || [];
  const vendorLinkedWallets =
    Array.isArray(topUp.vendorWalletDetails) &&
    topUp.vendorWalletDetails.length > 0
      ? topUp.vendorWalletDetails
      : topUp.vendor?.wallets || [];

  const submitDisabled =
    mutating ||
    selectedIds.length === 0 ||
    numericApproved <= 0 ||
    (splitMode && !splitSummary.isBalanced);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#132243]/45 p-3 sm:p-6 backdrop-blur-xs">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="glass-panel-elevated flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl text-xs"
      >
        {/* Sticky Modal Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#132243]/10 px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-[#132243]">
                Assign Company Wallets & Banks
              </h3>
              <span className="rounded-full bg-[#2477FB]/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#2477FB]">
                {topUp.topUpId}
              </span>
              {vendorCountryIso && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#132243]/10 bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-[#132243]/90">
                  {isoToFlag(vendorCountryIso)} {vendorCountryName || vendorCountryIso}{" "}
                  {vendorCountryCode ? `(${vendorCountryCode})` : ""}
                </span>
              )}
            </div>
            <p className="mt-1 text-slate-600">
              Vendor:{" "}
              <strong className="text-[#132243]">
                {topUp.vendor
                  ? `${topUp.vendor.firstName} ${topUp.vendor.lastName}`
                  : "Vendor"}
              </strong>{" "}
              ({topUp.vendor?.email}) · Requested{" "}
              <strong className="font-mono text-[#2477FB]">
                {formatINR(topUp.requestedAmount)}
              </strong>{" "}
              via{" "}
              <span className="uppercase font-semibold text-[#132243]/90">
                {topUp.preferredPaymentMethod}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-xl p-1.5 text-slate-500 hover:bg-[#76AFF7]/12 hover:text-[#132243]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Vendor Submitted Account Info + Pre-Requested Destinations */}
          {(vendorLinkedBanks.length > 0 ||
            vendorLinkedWallets.length > 0 ||
            (topUp.requestedDestinationsSnapshot?.length ?? 0) > 0 ||
            topUp.notes) && (
            <div className="glass-subtle rounded-2xl p-4 space-y-2.5">
              <div className="font-bold text-[#132243] text-[11px] uppercase tracking-wider">
                Vendor Request Context & Linked Accounts
              </div>

              {Array.isArray(topUp.requestedDestinationsSnapshot) &&
                topUp.requestedDestinationsSnapshot.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-[#2477FB]">
                      Vendor Pre-Selected Options:
                    </span>
                    {topUp.requestedDestinationsSnapshot.map((snap, i) => (
                      <span
                        key={i}
                        className="rounded-lg bg-[#2477FB]/12 px-2.5 py-1 font-medium text-[#132243]"
                      >
                        {String(snap.type || "").toLowerCase() === "bank"
                          ? "Bank"
                          : "Wallet"}
                        : {String(snap.name || snap.bankName || snap.walletName || "Option")}
                      </span>
                    ))}
                  </div>
                )}

              {vendorLinkedBanks.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-700">
                    Vendor Banks ({vendorLinkedBanks.length}):
                  </span>
                  {vendorLinkedBanks.map((b, i) => {
                    const rec = b as unknown as Record<string, unknown>;
                    return (
                      <span
                        key={i}
                        className="rounded-lg bg-white/80 border border-[#132243]/10 px-2.5 py-1 font-mono text-[11px] text-[#132243]/90"
                      >
                        {String(rec.bankName || "Bank")} ·{" "}
                        {String(rec.accountNumber || "")}
                      </span>
                    );
                  })}
                </div>
              )}

              {vendorLinkedWallets.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-700">
                    Vendor Wallets ({vendorLinkedWallets.length}):
                  </span>
                  {vendorLinkedWallets.map((w, i) => {
                    const rec = w as unknown as Record<string, unknown>;
                    return (
                      <span
                        key={i}
                        className="rounded-lg bg-white/80 border border-[#132243]/10 px-2.5 py-1 font-mono text-[11px] text-[#132243]/90"
                      >
                        {String(rec.walletName || "Wallet")} ·{" "}
                        {String(rec.walletId || "")}
                      </span>
                    );
                  })}
                </div>
              )}

              {topUp.notes && (
                <p className="text-slate-600 italic">Vendor Note: {topUp.notes}</p>
              )}
            </div>
          )}

          {/* Approved Amount + Split Mode Controls */}
          <div className="glass-subtle rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-end">
              <div>
                <label className="flex items-center gap-1.5 font-bold text-[#132243]/90 mb-1.5">
                  <Coins className="h-3.5 w-3.5 text-[#2477FB]" />
                  Approved Top-Up Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={approvedAmount}
                  onChange={(e) => {
                    setApprovedAmount(e.target.value);
                    if (splitMode && selectedIds.length > 0 && !hasManualSplit) {
                      const nextTarget = Math.max(0, Number(e.target.value) || 0);
                      applyEqualSplit(selectedIds, nextTarget);
                    }
                  }}
                  className="w-full rounded-xl border border-[#132243]/12 bg-white px-3.5 py-2.5 font-mono text-sm font-bold text-[#132243] focus:border-[#2477FB] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2477FB]/15 bg-[#2477FB]/6 px-3.5 py-2.5">
                <label className="flex items-center gap-2.5 cursor-pointer font-semibold text-[#132243]">
                  <input
                    type="checkbox"
                    checked={splitMode}
                    onChange={(e) => handleToggleSplitMode(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#2477FB]"
                  />
                  <span className="inline-flex items-center gap-1.5">
                    <Split className="h-3.5 w-3.5 text-[#2477FB]" />
                    Split Amount Across Selected Banks & Wallets
                  </span>
                </label>
                {splitMode && (
                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={() => {
                      setHasManualSplit(false);
                      applyEqualSplit(selectedIds, numericApproved);
                    }}
                    className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2477FB] border border-[#2477FB]/20 hover:bg-[#76AFF7]/15 disabled:opacity-40"
                  >
                    Equal Split
                  </button>
                )}
              </div>
            </div>

            {splitMode && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 font-medium ${
                  splitSummary.isBalanced
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-900"
                    : "border-amber-500/35 bg-amber-500/10 text-amber-900"
                }`}
              >
                <span className="font-mono">
                  Allocated: {formatINR(splitSummary.allocated)} / Target:{" "}
                  {formatINR(numericApproved)}
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  {splitSummary.isBalanced ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                      Split balanced across {selectedIds.length} destination(s)
                    </>
                  ) : splitSummary.diff > 0 ? (
                    `Remaining to allocate: ${formatINR(splitSummary.diff)}`
                  ) : (
                    `Exceeds approved amount by ${formatINR(Math.abs(splitSummary.diff))}`
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Filter Toolbar for Company Destinations */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "bank", "wallet"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`rounded-xl px-3 py-1.5 font-semibold capitalize ${
                    typeFilter === t
                      ? "bg-[#132243] text-white"
                      : "glass-subtle text-slate-700 hover:bg-white"
                  }`}
                >
                  {t === "all" ? "All Types" : `${t}s`}
                </button>
              ))}

              {vendorCountryIso && (
                <button
                  type="button"
                  onClick={() => setScopeToCountry((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-semibold ${
                    scopeToCountry
                      ? "bg-[#2477FB] text-white"
                      : "glass-subtle text-slate-700 hover:bg-white"
                  }`}
                >
                  <Globe2 className="h-3.5 w-3.5" />
                  {scopeToCountry
                    ? `Vendor Country (${vendorCountryIso})`
                    : "All Countries"}
                </button>
              )}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search bank, wallet, IFSC, UPI..."
                className="w-full rounded-xl border border-[#132243]/12 bg-white/80 py-2 pl-8 pr-3 text-xs text-[#132243]"
              />
            </div>
          </div>

          {/* Country-Matched Destinations List */}
          {loadingDest ? (
            <TableSkeleton rows={5} cols={4} />
          ) : destError ? (
            <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-4 text-rose-800">
              {destError}
            </div>
          ) : visibleDestinations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#132243]/15 bg-white/40 p-8 text-center space-y-2">
              <p className="font-semibold text-slate-700">
                No active {typeFilter === "all" ? "" : `${typeFilter} `}
                company destinations found
                {scopeToCountry && vendorCountryIso
                  ? ` for ${vendorCountryName || vendorCountryIso}`
                  : ""}
                .
              </p>
              {scopeToCountry && vendorCountryIso && (
                <button
                  type="button"
                  onClick={() => setScopeToCountry(false)}
                  className="rounded-xl bg-[#132243] px-3.5 py-2 font-semibold text-white"
                >
                  Show All Countries Destinations
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {visibleDestinations.map((d) => {
                const checked = selectedIds.includes(d.id);
                const isPreRequested = requestedIdSet.has(d.id);
                const isBank = d.type === "bank";
                const withinLimits =
                  numericApproved >= d.minAmount && numericApproved <= d.maxAmount;

                return (
                  <div
                    key={d.id}
                    className={`smooth-transition flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                      checked
                        ? "border-[#2477FB]/45 bg-[#2477FB]/8"
                        : isPreRequested
                          ? "border-[#76AFF7]/40 bg-white/90"
                          : "border-[#132243]/10 bg-white/80"
                    }`}
                  >
                    <label className="flex flex-1 min-w-0 sm:min-w-[240px] items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDestination(d.id)}
                        className="mt-1 h-4 w-4 rounded accent-[#2477FB]"
                      />
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isBank ? (
                            <Landmark className="h-3.5 w-3.5 text-[#2477FB]" />
                          ) : (
                            <Wallet className="h-3.5 w-3.5 text-[#0E7490]" />
                          )}
                          <span className="font-bold text-[#132243]">
                            {d.name}
                          </span>
                          <span className="rounded-md bg-[#132243]/6 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                            {d.type}
                          </span>
                          {d.countryIso && (
                            <span className="rounded-md bg-[#132243]/6 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                              {isoToFlag(d.countryIso)} {d.countryIso}
                            </span>
                          )}
                          {isPreRequested && (
                            <span className="rounded-md bg-[#2477FB]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#2477FB]">
                              Vendor Requested
                            </span>
                          )}
                          {withinLimits && (
                            <span className="rounded-md bg-emerald-600/12 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              In Limit
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-slate-700 break-words">
                          {isBank
                            ? `${d.bankName || d.name} · Acct: ${d.accountNumber || "Configure in Destinations"} · IFSC: ${d.ifscCode || "--"}`
                            : `${d.walletName || d.name} · ID/VPA: ${d.walletId || "Configure in Destinations"}`}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Limits: {formatINR(d.minAmount)} –{" "}
                          {formatINR(d.maxAmount)} · Daily Cap:{" "}
                          {formatINR(d.dailyLimit)}
                        </p>
                      </div>
                    </label>

                    {splitMode && (
                      <div className="w-full sm:w-44 shrink-0">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#2477FB] mb-1">
                          Split Amount (₹)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={splitAmounts[d.id] ?? ""}
                          onChange={(e) =>
                            handleSplitAmountChange(d.id, e.target.value)
                          }
                          placeholder="e.g. 100000"
                          className="w-full rounded-xl border border-[#2477FB]/30 bg-white px-3 py-2 font-mono text-xs font-bold text-[#132243] focus:border-[#2477FB] focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Instructions */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Optional Instructions for Vendor
            </label>
            <input
              type="text"
              value={adminMessage}
              onChange={(e) => setAdminMessage(e.target.value)}
              placeholder="e.g. Transfer ₹1,00,000 to UPI and ₹4,00,000 via IMPS to HDFC Bank..."
              className="w-full rounded-xl border border-[#132243]/12 bg-white px-3.5 py-2.5 text-xs text-[#132243]"
            />
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#132243]/10 px-6 py-4 bg-white/40">
          <span className="text-slate-600">
            Selected:{" "}
            <strong className="text-[#132243]">
              {selectedIds.length} destination(s)
            </strong>
            {splitMode ? " · Split Mode Active" : ""}
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="glass-subtle rounded-xl px-4 py-2.5 font-semibold text-slate-700 hover:bg-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitDisabled}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-5 py-2.5 font-semibold text-white hover:bg-[#1D3566] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {mutating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mutating
                ? "Assigning..."
                : splitMode
                  ? `Assign Split (${selectedIds.length})`
                  : `Send Destinations (${selectedIds.length})`}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
