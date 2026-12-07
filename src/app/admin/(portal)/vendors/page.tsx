"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  FileCheck2,
  Loader2,
  Percent,
  Power,
  Search,
  X,
  XCircle,
} from "lucide-react";
import { DetailDrawerSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToastBanner } from "@/components/ui/ToastBanner";
import { useAdminRealtimeRefresh } from "@/hooks/useAdminRealtimeRefresh";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { formatDateTime, formatINR } from "@/lib/apiClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  approveVendorThunk,
  clearSelectedVendor,
  fetchVendorDetailThunk,
  fetchVendorsThunk,
  rejectVendorThunk,
  removeManualCommissionThunk,
  reviewVendorDocumentThunk,
  setManualCommissionThunk,
  toggleVendorActiveThunk,
  toggleVendorWithdrawalEligibilityThunk,
} from "@/store/slices/vendorsSlice";

const FILTER_TABS = [
  { key: "all", label: "All Vendors" },
  { key: "pending", label: "Pending KYC" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

function VendorsContent() {
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get("status") || "all";

  const dispatch = useAppDispatch();
  const {
    vendors,
    selectedVendor,
    pagination,
    loading,
    refreshing,
    detailLoading,
    pendingVendorActions,
    pendingDocIds,
    error,
  } = useAppSelector((state) => state.vendors);

  const [status, setStatus] = useState(initialStatus);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [commRate, setCommRate] = useState("1.5");
  const [commReason, setCommReason] = useState("");
  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    const promise = dispatch(
      fetchVendorsThunk({ status, search: debouncedSearch, page, limit: 15 })
    );
    return () => {
      promise.abort();
    };
  }, [dispatch, status, debouncedSearch, page]);

  const activeVendorId = selectedVendor?.id;
  const handleRealtimeRefresh = useCallback(() => {
    void dispatch(
      fetchVendorsThunk({
        status,
        search: debouncedSearch,
        page,
        limit: 15,
        silent: true,
      })
    );
    if (activeVendorId) {
      void dispatch(
        fetchVendorDetailThunk({ vendorId: activeVendorId, silent: true })
      );
    }
  }, [dispatch, status, debouncedSearch, page, activeVendorId]);

  useAdminRealtimeRefresh(
    ["vendor:updated", "tier:updated", "wallet:updated", "confirmation:updated"],
    handleRealtimeRefresh
  );

  const activeToast = toast ?? (error ? { tone: "error" as const, message: error } : null);

  const handleOpenDetail = (vendorId: string) => {
    setCommReason("");
    void dispatch(fetchVendorDetailThunk(vendorId));
  };

  const handleApprove = async (vendorId: string) => {
    const res = await dispatch(approveVendorThunk(vendorId));
    if (approveVendorThunk.fulfilled.match(res)) {
      setToast({ tone: "success", message: "Vendor KYC approved and added to FCFS queue." });
      void dispatch(
        fetchVendorsThunk({
          status,
          search: debouncedSearch,
          page,
          limit: 15,
          silent: true,
          force: true,
        })
      );
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectTargetId || !rejectReason.trim()) return;
    const res = await dispatch(
      rejectVendorThunk({ vendorId: rejectTargetId, rejectionReason: rejectReason.trim() })
    );
    if (rejectVendorThunk.fulfilled.match(res)) {
      setToast({ tone: "success", message: "Vendor KYC rejected." });
      setRejectTargetId(null);
      setRejectReason("");
      void dispatch(
        fetchVendorsThunk({
          status,
          search: debouncedSearch,
          page,
          limit: 15,
          silent: true,
          force: true,
        })
      );
    }
  };

  const handleToggleActive = async (vendorId: string, activate: boolean) => {
    const res = await dispatch(toggleVendorActiveThunk({ vendorId, activate }));
    if (toggleVendorActiveThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: `Vendor account ${activate ? "activated" : "deactivated"}.`,
      });
    }
  };

  const handleToggleWithdrawalEligibility = async (
    vendorId: string,
    eligible: boolean
  ) => {
    const res = await dispatch(
      toggleVendorWithdrawalEligibilityThunk({
        vendorId,
        eligible,
        reason: eligible
          ? "Manually enabled by Super Admin"
          : "Disabled by Super Admin",
      })
    );
    if (toggleVendorWithdrawalEligibilityThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: `Vendor withdrawal eligibility ${eligible ? "enabled" : "disabled"}.`,
      });
      void dispatch(fetchVendorDetailThunk({ vendorId, silent: true }));
    }
  };

  const handleReviewDoc = async (
    vendorId: string,
    documentId: string,
    docStatus: "approved" | "rejected"
  ) => {
    const res = await dispatch(
      reviewVendorDocumentThunk({ vendorId, documentId, status: docStatus })
    );
    if (reviewVendorDocumentThunk.fulfilled.match(res)) {
      setToast({ tone: "success", message: `Document marked ${docStatus}.` });
      void dispatch(fetchVendorDetailThunk({ vendorId, silent: true }));
    }
  };

  const handleAssignCommission = async (vendorId: string) => {
    const rateNum = Number(commRate);
    if (!Number.isFinite(rateNum) || rateNum < 0) {
      setToast({ tone: "error", message: "Enter a valid commission percentage." });
      return;
    }
    const res = await dispatch(
      setManualCommissionThunk({
        vendorId,
        commissionRate: rateNum,
        reason: commReason.trim() || "SuperAdmin manual override",
      })
    );
    if (setManualCommissionThunk.fulfilled.match(res)) {
      setToast({ tone: "success", message: `Manual commission set to ${rateNum}%.` });
      void dispatch(fetchVendorDetailThunk({ vendorId, silent: true }));
      void dispatch(
        fetchVendorsThunk({
          status,
          search: debouncedSearch,
          page,
          limit: 15,
          silent: true,
          force: true,
        })
      );
    }
  };

  const handleResetAutoCommission = async (vendorId: string) => {
    const res = await dispatch(removeManualCommissionThunk(vendorId));
    if (removeManualCommissionThunk.fulfilled.match(res)) {
      setToast({ tone: "success", message: "Auto tier commission restored." });
      void dispatch(fetchVendorDetailThunk({ vendorId, silent: true }));
      void dispatch(
        fetchVendorsThunk({
          status,
          search: debouncedSearch,
          page,
          limit: 15,
          silent: true,
          force: true,
        })
      );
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

      {/* Filter & Search Header */}
      <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setStatus(tab.key);
                setPage(1);
              }}
              className={`smooth-transition rounded-xl px-3.5 py-2 text-xs font-semibold ${
                status === tab.key
                  ? "bg-[#132243] text-white shadow-xs"
                  : "text-slate-600 hover:bg-white/70 hover:text-[#132243]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {refreshing && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Updating...
            </span>
          )}
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search vendor name, email, phone..."
              className="w-full rounded-xl border border-[#132243]/10 bg-white/70 py-2 pl-9 pr-3 text-xs text-[#132243] placeholder:text-slate-400 focus:border-[#2477FB] focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      {loading && vendors.length === 0 ? (
        <TableSkeleton rows={7} cols={6} />
      ) : (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#132243]/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3.5 font-semibold">Vendor</th>
                  <th className="px-4 py-3.5 font-semibold">Tier & Comm.</th>
                  <th className="px-4 py-3.5 font-semibold">Wallet Balance</th>
                  <th className="px-4 py-3.5 font-semibold">KYC Status</th>
                  <th className="px-4 py-3.5 font-semibold">Account</th>
                  <th className="px-4 py-3.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/6">
                {vendors.map((v) => (
                  <tr key={v.id} className="hover:bg-white/45 smooth-transition">
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[#132243]">
                        {v.firstName} {v.lastName}
                      </div>
                      <div className="text-[11px] text-slate-500">{v.email}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {v.mobileNumber || "--"}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[#132243]/90">
                        {v.currentTierDisplayName || v.currentTier || "Bronze V"}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono text-[11px] text-[#2477FB] font-semibold">
                          {Number(v.effectiveCommissionRate ?? 1).toFixed(2)}%
                        </span>
                        <StatusBadge status={v.commissionMode || "AUTO"} />
                      </div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className="font-mono text-[10.5px] text-slate-600">
                          Silver V: {Math.min(2, v.silverVAchievementCount ?? 0)}/2
                        </span>
                        <StatusBadge
                          status={v.isWithdrawalEligible ? "eligible" : "locked"}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums">
                      <div className="font-semibold text-[#132243]">
                        {formatINR(v.financialWallet?.balance ?? 0)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Locked: {formatINR(v.financialWallet?.lockedBalance ?? 0)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={v.verificationStatus} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={v.isActive ? "active" : "inactive"} />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(v.id)}
                          className="glass-subtle inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-[#132243]/90 hover:bg-white"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Inspect
                        </button>
                        {v.verificationStatus === "pending" && (
                          <>
                            <button
                              type="button"
                              disabled={Boolean(pendingVendorActions[v.id])}
                              onClick={() => void handleApprove(v.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-65 cursor-pointer"
                            >
                              {pendingVendorActions[v.id] === "approve" ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}
                              {pendingVendorActions[v.id] === "approve"
                                ? "Approving..."
                                : "Approve"}
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(pendingVendorActions[v.id])}
                              onClick={() => setRejectTargetId(v.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-65 cursor-pointer"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {vendors.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No vendors matched the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-[#132243]/8 px-4 py-3 text-xs text-slate-600">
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

      {/* Reject Reason Modal */}
      {rejectTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#132243]/40 p-4 backdrop-blur-xs">
          <div className="glass-panel-elevated max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#132243]">
                Reject Vendor KYC Application
              </h3>
              <button
                type="button"
                onClick={() => setRejectTargetId(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-[#76AFF7]/12"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Provide clear rejection reason for the vendor..."
              className="w-full rounded-xl border border-[#132243]/12 bg-white/80 p-3 text-xs text-[#132243] focus:border-[#2477FB] focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTargetId(null)}
                className="glass-subtle rounded-xl px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  (rejectTargetId
                    ? pendingVendorActions[rejectTargetId] === "reject"
                    : false) || !rejectReason.trim()
                }
                onClick={() => void handleRejectConfirm()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {rejectTargetId &&
                pendingVendorActions[rejectTargetId] === "reject" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                {rejectTargetId &&
                pendingVendorActions[rejectTargetId] === "reject"
                  ? "Rejecting..."
                  : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Vendor Detail & Commission Drawer */}
      {(selectedVendor || detailLoading) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#132243]/35 backdrop-blur-xs">
          <div className="glass-panel-elevated h-full w-full max-w-2xl overflow-y-auto p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-[#132243]/10 pb-4">
              <h2 className="text-base font-bold text-[#132243]">
                Vendor Inspection & Controls
              </h2>
              <button
                type="button"
                onClick={() => dispatch(clearSelectedVendor())}
                className="rounded-xl p-2 text-slate-500 hover:bg-[#76AFF7]/12"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {detailLoading || !selectedVendor ? (
              <DetailDrawerSkeleton />
            ) : (
              <div className="space-y-6 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {selectedVendor.profilePhoto ? (
                      <img
                        src={selectedVendor.profilePhoto}
                        alt={selectedVendor.firstName}
                        className="h-14 w-14 rounded-2xl object-cover border border-[#132243]/10"
                      />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#132243] text-lg font-bold text-white">
                        {selectedVendor.firstName.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <h3 className="text-base font-bold text-[#132243]">
                        {selectedVendor.firstName} {selectedVendor.lastName}
                      </h3>
                      <p className="text-slate-600">{selectedVendor.email}</p>
                      <p className="font-mono text-slate-500">
                        {selectedVendor.mobileNumber} · {selectedVendor.countryName || "India"}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <StatusBadge status={selectedVendor.verificationStatus} />
                    <StatusBadge status={selectedVendor.isActive ? "active" : "inactive"} />
                  </div>
                </div>

                {/* Account Action Buttons */}
                <div className="flex flex-wrap gap-2">
                  {selectedVendor.verificationStatus !== "approved" && (
                    <button
                      type="button"
                      disabled={
                        pendingVendorActions[selectedVendor.id] === "approve"
                      }
                      onClick={() => void handleApprove(selectedVendor.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-65 cursor-pointer"
                    >
                      {pendingVendorActions[selectedVendor.id] === "approve" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      {pendingVendorActions[selectedVendor.id] === "approve"
                        ? "Approving..."
                        : "Approve KYC"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={
                      pendingVendorActions[selectedVendor.id] === "toggle"
                    }
                    onClick={() =>
                      void handleToggleActive(
                        selectedVendor.id,
                        !selectedVendor.isActive
                      )
                    }
                    className="glass-subtle inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-semibold text-[#132243]/90 hover:bg-white disabled:opacity-65 cursor-pointer"
                  >
                    {pendingVendorActions[selectedVendor.id] === "toggle" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Power className="h-3.5 w-3.5" />
                    )}
                    {pendingVendorActions[selectedVendor.id] === "toggle"
                      ? "Updating..."
                      : selectedVendor.isActive
                        ? "Deactivate Vendor"
                        : "Activate Vendor"}
                  </button>
                  <button
                    type="button"
                    disabled={
                      pendingVendorActions[selectedVendor.id] === "eligibility"
                    }
                    onClick={() =>
                      void handleToggleWithdrawalEligibility(
                        selectedVendor.id,
                        !selectedVendor.isWithdrawalEligible
                      )
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-semibold disabled:opacity-65 cursor-pointer ${
                      selectedVendor.isWithdrawalEligible
                        ? "bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
                        : "bg-[#2477FB] text-white hover:bg-[#1B66E0]"
                    }`}
                  >
                    {pendingVendorActions[selectedVendor.id] ===
                    "eligibility" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    {pendingVendorActions[selectedVendor.id] === "eligibility"
                      ? "Updating..."
                      : selectedVendor.isWithdrawalEligible
                        ? "Disable Withdrawals"
                        : "Enable Withdrawals"}
                  </button>
                </div>

                {/* Wallet Snapshot */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="glass-subtle rounded-xl p-3">
                    <span className="text-[11px] text-slate-500">Wallet Balance</span>
                    <p className="mt-1 font-mono text-sm font-bold text-[#132243]">
                      {formatINR(selectedVendor.financialWallet?.balance ?? 0)}
                    </p>
                  </div>
                  <div className="glass-subtle rounded-xl p-3">
                    <span className="text-[11px] text-slate-500">Comm. Available</span>
                    <p className="mt-1 font-mono text-sm font-bold text-[#132243]">
                      {formatINR(selectedVendor.financialWallet?.commissionBalance ?? 0)}
                    </p>
                  </div>
                  <div className="glass-subtle rounded-xl p-3">
                    <span className="text-[11px] text-slate-500">Silver V & Withdrawals</span>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-[#132243]">
                        {Math.min(2, selectedVendor.silverVAchievementCount ?? 0)}/2
                      </span>
                      <StatusBadge
                        status={
                          selectedVendor.isWithdrawalEligible ? "eligible" : "locked"
                        }
                      />
                    </div>
                  </div>
                  <div className="glass-subtle rounded-xl p-3">
                    <span className="text-[11px] text-slate-500">Current Tier</span>
                    <p className="mt-1 font-semibold text-[#2477FB]">
                      {selectedVendor.currentTierDisplayName || "Bronze V"} (
                      {selectedVendor.effectiveCommissionRate ?? 1}%)
                    </p>
                  </div>
                </div>

                {selectedVendor.tierAchievements &&
                  selectedVendor.tierAchievements.length > 0 && (
                    <div className="glass-subtle rounded-2xl p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#132243]">
                          Verified Lifetime Silver V Achievements (
                          {selectedVendor.silverVAchievementCount ??
                            selectedVendor.tierAchievements.length}
                          )
                        </span>
                        <StatusBadge
                          status={
                            selectedVendor.isWithdrawalEligible ? "eligible" : "locked"
                          }
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {selectedVendor.tierAchievements.map((ach) => (
                          <span
                            key={ach.id}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2.5 py-1 text-[11px] font-semibold text-amber-900"
                          >
                            {ach.monthLabel || `${ach.month}/${ach.year}`} ·{" "}
                            {ach.achievedTierName} ({formatINR(ach.totalMonthlyTopUp)})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Manual Commission Override */}
                <div className="glass-subtle rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#132243]">
                      <Percent className="h-3.5 w-3.5 text-[#2477FB]" />
                      Commission Override Controls
                    </span>
                    <StatusBadge status={selectedVendor.commissionMode || "AUTO"} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="number"
                      step="0.05"
                      value={commRate}
                      onChange={(e) => setCommRate(e.target.value)}
                      placeholder="Rate (%)"
                      className="rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono text-xs text-[#132243]"
                    />
                    <input
                      type="text"
                      value={commReason}
                      onChange={(e) => setCommReason(e.target.value)}
                      placeholder="Reason for override"
                      className="sm:col-span-2 rounded-xl border border-[#132243]/12 bg-white px-3 py-2 text-xs text-[#132243]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={
                        pendingVendorActions[selectedVendor.id] === "commission"
                      }
                      onClick={() => void handleAssignCommission(selectedVendor.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-3.5 py-2 font-semibold text-white hover:bg-[#1D3566] disabled:opacity-65 cursor-pointer"
                    >
                      {pendingVendorActions[selectedVendor.id] ===
                      "commission" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : null}
                      Apply Manual Rate
                    </button>
                    {selectedVendor.commissionMode === "MANUAL" && (
                      <button
                        type="button"
                        disabled={
                          pendingVendorActions[selectedVendor.id] === "commission"
                        }
                        onClick={() => void handleResetAutoCommission(selectedVendor.id)}
                        className="glass-subtle rounded-xl px-3.5 py-2 font-semibold text-slate-700 hover:bg-white disabled:opacity-65 cursor-pointer"
                      >
                        Restore Auto Tier Rate
                      </button>
                    )}
                  </div>
                </div>

                {/* KYC Documents */}
                <div className="space-y-2.5">
                  <h4 className="font-bold text-[#132243] flex items-center gap-1.5">
                    <FileCheck2 className="h-4 w-4 text-slate-600" />
                    KYC Documents ({selectedVendor.documents?.length ?? 0})
                  </h4>
                  {(selectedVendor.documents || []).map((doc) => (
                    <div
                      key={doc.id}
                      className="glass-subtle rounded-xl p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-semibold text-[#132243]">{doc.title}</p>
                        <p className="text-[11px] text-slate-500">
                          {doc.documentType} · {formatDateTime(doc.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={doc.status} />
                        <a
                          href={doc.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg bg-white px-2.5 py-1 font-semibold text-[#2477FB] border border-[#132243]/10"
                        >
                          View File
                        </a>
                        {doc.status === "pending" && (
                          <>
                            <button
                              type="button"
                              disabled={Boolean(pendingDocIds[doc.id])}
                              onClick={() =>
                                void handleReviewDoc(selectedVendor.id, doc.id, "approved")
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white disabled:opacity-65 cursor-pointer"
                            >
                              {pendingDocIds[doc.id] === "approved" ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : null}
                              Verify
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(pendingDocIds[doc.id])}
                              onClick={() =>
                                void handleReviewDoc(selectedVendor.id, doc.id, "rejected")
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white disabled:opacity-65 cursor-pointer"
                            >
                              {pendingDocIds[doc.id] === "rejected" ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : null}
                              Decline
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                  {selectedVendor.document && (
                    <div className="glass-subtle rounded-xl p-3 flex items-center justify-between">
                      <span className="font-medium text-slate-700">
                        Legacy Profile Registration Document
                      </span>
                      <a
                        href={selectedVendor.document}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg bg-white px-2.5 py-1 font-semibold text-[#2477FB] border border-[#132243]/10"
                      >
                        Open Attachment
                      </a>
                    </div>
                  )}
                </div>

                {/* Linked Bank & Wallet Accounts */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="glass-subtle rounded-xl p-3.5 space-y-2">
                    <h4 className="font-bold text-[#132243]">
                      Bank Accounts ({selectedVendor.bankAccounts?.length ?? 0})
                    </h4>
                    {(selectedVendor.bankAccounts || []).map((b) => (
                      <div
                        key={b.id}
                        className="rounded-lg bg-white/70 p-2.5 border border-[#132243]/6"
                      >
                        <p className="font-semibold text-[#132243]/90">{b.bankName}</p>
                        <p className="font-mono text-[11px] text-slate-600">
                          {b.accountNumber} · {b.ifscCode}
                        </p>
                      </div>
                    ))}
                  </div>
                  <div className="glass-subtle rounded-xl p-3.5 space-y-2">
                    <h4 className="font-bold text-[#132243]">
                      Wallets / UPI ({selectedVendor.wallets?.length ?? 0})
                    </h4>
                    {(selectedVendor.wallets || []).map((w) => (
                      <div
                        key={w.id}
                        className="rounded-lg bg-white/70 p-2.5 border border-[#132243]/6"
                      >
                        <p className="font-semibold text-[#132243]/90">{w.walletName}</p>
                        <p className="font-mono text-[11px] text-slate-600">
                          {w.walletId}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminVendorsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={7} cols={6} />}>
      <VendorsContent />
    </Suspense>
  );
}
