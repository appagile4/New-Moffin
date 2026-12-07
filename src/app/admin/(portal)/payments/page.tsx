"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Landmark,
  Loader2,
  Pencil,
  Plus,
  Power,
  Send,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { DetailDrawerSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToastBanner } from "@/components/ui/ToastBanner";
import { useAdminRealtimeRefresh } from "@/hooks/useAdminRealtimeRefresh";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { formatDateTime, formatINR } from "@/lib/apiClient";
import type { PaymentDestinationRecord, TopUpRequestRecord } from "@/types/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  approveConfirmationThunk,
  clearSelectedClientWithdrawal,
  createDestinationThunk,
  deleteDestinationThunk,
  fetchClientWithdrawalDetailThunk,
  fetchClientWithdrawalsThunk,
  fetchConfirmationsThunk,
  fetchDestinationsThunk,
  fetchTopUpsThunk,
  fetchVendorWithdrawalsThunk,
  rejectConfirmationThunk,
  rejectVendorWithdrawalThunk,
  respondTopUpThunk,
  sendClientWithdrawalPaymentThunk,
  sendVendorWithdrawalPaymentThunk,
  toggleDestinationThunk,
  updateDestinationThunk,
  type PaymentTabKey,
} from "@/store/slices/paymentsSlice";

const RespondTopUpModal = dynamic(
  () =>
    import("@/components/payments/RespondTopUpModal").then(
      (m) => m.RespondTopUpModal
    ),
  { ssr: false }
);

type TabKey = PaymentTabKey;

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: "topups", label: "Top-Up Requests" },
  { key: "confirmations", label: "Proof Confirmations" },
  { key: "client-withdrawals", label: "Client Withdrawals" },
  { key: "vendor-withdrawals", label: "Vendor Withdrawals" },
  { key: "destinations", label: "Company Destinations" },
];

function PaymentsContent() {
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab") as TabKey | null;
  const [tab, setTab] = useState<TabKey>(
    rawTab && TABS.some((t) => t.key === rawTab) ? rawTab : "topups"
  );

  const dispatch = useAppDispatch();
  const {
    topUps,
    confirmations,
    destinations,
    vendorWithdrawals,
    clientWithdrawals,
    selectedClientWithdrawal,
    tabLoading,
    tabRefreshing,
    detailLoading,
    savingDestination,
    pendingActionById,
    error,
  } = useAppSelector((state) => state.payments);

  const [statusFilter, setStatusFilter] = useState("all");
  const [destSearch, setDestSearch] = useState("");
  const debouncedDestSearch = useDebouncedValue(destSearch, 300);
  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  // Top-up respond modal state
  const [respondTargetTopUp, setRespondTargetTopUp] =
    useState<TopUpRequestRecord | null>(null);

  // Reject proof modal state
  const [rejectConfId, setRejectConfId] = useState<string | null>(null);
  const [rejectConfReason, setRejectConfReason] = useState("");

  // Vendor withdrawal payout modal state
  const [vwPayId, setVwPayId] = useState<string | null>(null);
  const [vwUtr, setVwUtr] = useState("");
  const [vwNotes, setVwNotes] = useState("");
  const [vwFile, setVwFile] = useState<File | null>(null);
  const [vwRejectId, setVwRejectId] = useState<string | null>(null);
  const [vwRejectReason, setVwRejectReason] = useState("");

  // Client withdrawal payout drawer state
  const [cwAdminCommPct, setCwAdminCommPct] = useState("2");
  const [cwVendorCommOverride, setCwVendorCommOverride] = useState("");
  const [cwUtr, setCwUtr] = useState("");
  const [cwNotes, setCwNotes] = useState("");
  const [cwFile, setCwFile] = useState<File | null>(null);

  // Create / edit destination modal
  const [destModalOpen, setDestModalOpen] = useState(false);
  const [editingDest, setEditingDest] = useState<PaymentDestinationRecord | null>(
    null
  );
  const [destForm, setDestForm] = useState({
    type: "bank",
    name: "",
    bankName: "",
    accountNumber: "",
    ifscCode: "",
    branchName: "",
    accountHolderName: "",
    walletName: "",
    walletId: "",
    countryName: "India",
    countryIso: "IN",
    minAmount: "100",
    maxAmount: "5000000",
    dailyLimit: "10000000",
    instructions: "",
  });
  const [destQrFile, setDestQrFile] = useState<File | null>(null);

  const loadTab = useCallback(
    (silent = false, force = false) => {
      if (tab === "topups") {
        return dispatch(fetchTopUpsThunk({ status: statusFilter, silent, force }));
      }
      if (tab === "confirmations") {
        return dispatch(
          fetchConfirmationsThunk({ status: statusFilter, silent, force })
        );
      }
      if (tab === "client-withdrawals") {
        return dispatch(
          fetchClientWithdrawalsThunk({ status: statusFilter, silent, force })
        );
      }
      if (tab === "vendor-withdrawals") {
        return dispatch(
          fetchVendorWithdrawalsThunk({ status: statusFilter, silent, force })
        );
      }
      return dispatch(
        fetchDestinationsThunk({
          search: debouncedDestSearch,
          limit: 50,
          silent,
          force,
        })
      );
    },
    [dispatch, tab, statusFilter, debouncedDestSearch]
  );

  useEffect(() => {
    const promise = loadTab(false, false);
    return () => {
      promise.abort();
    };
  }, [loadTab]);

  const activeClientWithdrawalId = selectedClientWithdrawal?.withdrawal?.id;
  const handleRealtimeRefresh = useCallback(() => {
    void loadTab(true, true);
    if (tab === "client-withdrawals" && activeClientWithdrawalId) {
      void dispatch(
        fetchClientWithdrawalDetailThunk({
          id: activeClientWithdrawalId,
          silent: true,
        })
      );
    }
  }, [loadTab, tab, activeClientWithdrawalId, dispatch]);

  useAdminRealtimeRefresh(
    [
      "topup:updated",
      "confirmation:updated",
      "destination:updated",
      "withdrawal:updated",
    ],
    handleRealtimeRefresh
  );

  const activeToast = toast ?? (error ? { tone: "error" as const, message: error } : null);

  const handleRespondTopUp = async (payload: {
    id: string;
    selectedDestinationIds: string[];
    approvedAmount: number;
    destinationAllocations?: Array<{ destinationId: string; amount: number }>;
    adminMessage?: string;
  }) => {
    const res = await dispatch(respondTopUpThunk(payload));
    if (respondTopUpThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: payload.destinationAllocations?.length
          ? `Split payment instructions assigned across ${payload.destinationAllocations.length} destination(s).`
          : "Destinations assigned and sent to vendor.",
      });
      setRespondTargetTopUp(null);
      void loadTab(true, true);
    }
  };

  const handleApproveProof = async (id: string) => {
    const res = await dispatch(approveConfirmationThunk(id));
    if (approveConfirmationThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: "Payment proof approved. Vendor wallet and monthly tier updated.",
      });
    }
  };

  const handleRejectProof = async () => {
    if (!rejectConfId || !rejectConfReason.trim()) return;
    const res = await dispatch(
      rejectConfirmationThunk({ id: rejectConfId, rejectionReason: rejectConfReason.trim() })
    );
    if (rejectConfirmationThunk.fulfilled.match(res)) {
      setToast({ tone: "success", message: "Payment confirmation rejected." });
      setRejectConfId(null);
      setRejectConfReason("");
    }
  };

  const handleOpenClientWithdrawal = async (id: string) => {
    setCwUtr("");
    setCwNotes("");
    setCwFile(null);
    setCwAdminCommPct("2");
    setCwVendorCommOverride("");
    const res = await dispatch(fetchClientWithdrawalDetailThunk(id));
    if (fetchClientWithdrawalDetailThunk.fulfilled.match(res)) {
      setCwVendorCommOverride(
        String(res.payload.clientFinancials.totalVendorCommission ?? 0)
      );
    }
  };

  const handleSendClientWithdrawal = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedClientWithdrawal || !cwUtr.trim()) return;
    const fd = new FormData();
    fd.append("transactionId", cwUtr.trim());
    fd.append("adminCommissionPercentage", cwAdminCommPct || "0");
    if (cwVendorCommOverride !== "") {
      fd.append("vendorCommissionDeducted", cwVendorCommOverride);
    }
    if (cwNotes.trim()) fd.append("adminNotes", cwNotes.trim());
    if (cwFile) fd.append("paymentProof", cwFile);

    const res = await dispatch(
      sendClientWithdrawalPaymentThunk({
        id: selectedClientWithdrawal.withdrawal.id,
        formData: fd,
      })
    );
    if (sendClientWithdrawalPaymentThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: "Payout submitted with commission settlement. Awaiting client confirmation.",
      });
      dispatch(clearSelectedClientWithdrawal());
    }
  };

  const handleSendVendorWithdrawal = async (e: FormEvent) => {
    e.preventDefault();
    if (!vwPayId || !vwUtr.trim()) return;
    const fd = new FormData();
    fd.append("transactionId", vwUtr.trim());
    if (vwNotes.trim()) fd.append("adminNotes", vwNotes.trim());
    if (vwFile) fd.append("paymentProof", vwFile);

    const res = await dispatch(
      sendVendorWithdrawalPaymentThunk({ id: vwPayId, formData: fd })
    );
    if (sendVendorWithdrawalPaymentThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: "Vendor withdrawal payout proof dispatched.",
      });
      setVwPayId(null);
      setVwUtr("");
      setVwNotes("");
      setVwFile(null);
    }
  };

  const handleRejectVendorWithdrawal = async (e: FormEvent) => {
    e.preventDefault();
    if (!vwRejectId || !vwRejectReason.trim()) return;
    const res = await dispatch(
      rejectVendorWithdrawalThunk({
        id: vwRejectId,
        rejectionReason: vwRejectReason.trim(),
      })
    );
    if (rejectVendorWithdrawalThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: "Vendor withdrawal request rejected.",
      });
      setVwRejectId(null);
      setVwRejectReason("");
    }
  };

  const openCreateDestinationModal = () => {
    setEditingDest(null);
    setDestForm({
      type: "bank",
      name: "",
      bankName: "",
      accountNumber: "",
      ifscCode: "",
      branchName: "",
      accountHolderName: "",
      walletName: "",
      walletId: "",
      countryName: "India",
      countryIso: "IN",
      minAmount: "100",
      maxAmount: "5000000",
      dailyLimit: "10000000",
      instructions: "",
    });
    setDestQrFile(null);
    setDestModalOpen(true);
  };

  const openEditDestinationModal = (d: PaymentDestinationRecord) => {
    setEditingDest(d);
    setDestForm({
      type: d.type,
      name: d.name || "",
      bankName: d.bankName || "",
      accountNumber: d.accountNumber || "",
      ifscCode: d.ifscCode || "",
      branchName: d.branchName || "",
      accountHolderName: d.accountHolderName || "",
      walletName: d.walletName || "",
      walletId: d.walletId || "",
      countryName: d.countryName || "India",
      countryIso: d.countryIso || "IN",
      minAmount: d.minAmount != null ? String(d.minAmount) : "100",
      maxAmount: d.maxAmount != null ? String(d.maxAmount) : "5000000",
      dailyLimit: d.dailyLimit != null ? String(d.dailyLimit) : "10000000",
      instructions: d.instructions || "",
    });
    setDestQrFile(null);
    setDestModalOpen(true);
  };

  const handleSaveDestination = async (e: FormEvent) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append("type", destForm.type);
    fd.append("name", destForm.name.trim());
    fd.append("countryName", destForm.countryName.trim());
    fd.append("countryIso", destForm.countryIso.trim().toUpperCase());
    if (destForm.minAmount.trim()) fd.append("minAmount", destForm.minAmount.trim());
    if (destForm.maxAmount.trim()) fd.append("maxAmount", destForm.maxAmount.trim());
    if (destForm.dailyLimit.trim()) fd.append("dailyLimit", destForm.dailyLimit.trim());
    if (editingDest || destForm.instructions.trim()) {
      fd.append("instructions", destForm.instructions.trim());
    }

    if (destForm.type === "bank") {
      if (editingDest || destForm.bankName.trim()) fd.append("bankName", destForm.bankName.trim());
      if (editingDest || destForm.accountNumber.trim()) fd.append("accountNumber", destForm.accountNumber.trim());
      if (editingDest || destForm.ifscCode.trim()) fd.append("ifscCode", destForm.ifscCode.trim().toUpperCase());
      if (editingDest || destForm.branchName.trim()) fd.append("branchName", destForm.branchName.trim());
      if (editingDest || destForm.accountHolderName.trim()) fd.append("accountHolderName", destForm.accountHolderName.trim());
    } else {
      if (editingDest || destForm.walletName.trim()) fd.append("walletName", destForm.walletName.trim());
      if (editingDest || destForm.walletId.trim()) fd.append("walletId", destForm.walletId.trim());
    }

    if (destQrFile) fd.append("qrCode", destQrFile);

    if (editingDest) {
      const res = await dispatch(
        updateDestinationThunk({ id: editingDest.id, formData: fd })
      );
      if (updateDestinationThunk.fulfilled.match(res)) {
        setToast({ tone: "success", message: "Company payment destination updated." });
        setDestModalOpen(false);
        setEditingDest(null);
        setDestQrFile(null);
      }
      return;
    }

    const res = await dispatch(createDestinationThunk(fd));
    if (createDestinationThunk.fulfilled.match(res)) {
      setToast({ tone: "success", message: "Company payment destination created." });
      setDestModalOpen(false);
      setDestQrFile(null);
    }
  };

  const currentTabEmpty =
    tab === "topups"
      ? topUps.length === 0
      : tab === "confirmations"
        ? confirmations.length === 0
        : tab === "client-withdrawals"
          ? clientWithdrawals.length === 0
          : tab === "vendor-withdrawals"
            ? vendorWithdrawals.length === 0
            : destinations.length === 0;
  const showTabSkeleton = tabLoading[tab] && currentTabEmpty;
  const isTabRefreshing = tabRefreshing[tab];

  return (
    <div className="space-y-5">
      {activeToast && (
        <ToastBanner
          tone={activeToast.tone}
          message={activeToast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* Sub-navigation Tabs */}
      <div className="glass-panel rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key);
                setStatusFilter("all");
              }}
              className={`smooth-transition rounded-xl px-3.5 py-2 text-xs font-semibold ${
                tab === t.key
                  ? "bg-[#132243] text-white shadow-xs"
                  : "text-slate-600 hover:bg-white/70"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {isTabRefreshing && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#132243]/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-600">
              <Loader2 className="h-3 w-3 animate-spin" />
              Updating...
            </span>
          )}
          {tab === "destinations" && (
            <div className="flex items-center gap-2">
              <input
                type="search"
                value={destSearch}
                onChange={(e) => setDestSearch(e.target.value)}
                placeholder="Search bank, wallet, country..."
                className="rounded-xl border border-[#132243]/12 bg-white/75 px-3 py-2 text-xs text-[#132243]"
              />
              <button
                type="button"
                onClick={openCreateDestinationModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Destination
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Content Area */}
      {showTabSkeleton ? (
        <TableSkeleton rows={7} cols={6} />
      ) : tab === "topups" ? (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#132243]/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3.5 font-semibold">Top-Up ID</th>
                  <th className="px-4 py-3.5 font-semibold">Vendor</th>
                  <th className="px-4 py-3.5 font-semibold">Amount / Method</th>
                  <th className="px-4 py-3.5 font-semibold">Country</th>
                  <th className="px-4 py-3.5 font-semibold">Status</th>
                  <th className="px-4 py-3.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/6">
                {topUps.map((tu) => (
                  <tr key={tu.id} className="hover:bg-white/45">
                    <td className="px-4 py-3.5 font-mono font-semibold text-[#132243]">
                      {tu.topUpId}
                      <div className="font-sans text-[11px] font-normal text-slate-500">
                        {formatDateTime(tu.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[#132243]">
                        {tu.vendor
                          ? `${tu.vendor.firstName} ${tu.vendor.lastName}`
                          : "--"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {tu.vendor?.email}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums">
                      <div className="font-bold text-[#132243]">
                        {formatINR(tu.requestedAmount)}
                      </div>
                      <div className="font-sans text-[11px] text-slate-500 capitalize">
                        Method: {tu.preferredPaymentMethod}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      {tu.countryName || tu.countryIso || "India"}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={tu.status} />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {(tu.status === "PENDING_ADMIN_RESPONSE" ||
                        tu.status === "AWAITING_PAYMENT") && (
                        <button
                          type="button"
                          onClick={() => setRespondTargetTopUp(tu)}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#132243] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D3566]"
                        >
                          <Send className="h-3 w-3" />
                          Assign Destinations
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === "confirmations" ? (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#132243]/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3.5 font-semibold">Confirmation / UTR</th>
                  <th className="px-4 py-3.5 font-semibold">Vendor</th>
                  <th className="px-4 py-3.5 font-semibold">Amount Paid</th>
                  <th className="px-4 py-3.5 font-semibold">Proof</th>
                  <th className="px-4 py-3.5 font-semibold">Status</th>
                  <th className="px-4 py-3.5 text-right font-semibold">Verify</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/6">
                {confirmations.map((c) => (
                  <tr key={c.id} className="hover:bg-white/45">
                    <td className="px-4 py-3.5">
                      <div className="font-mono font-semibold text-[#132243]">
                        {c.confirmationId}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        UTR: {c.transactionId}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[#132243]/90">
                        {c.vendor ? `${c.vendor.firstName} ${c.vendor.lastName}` : "--"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {c.vendor?.email}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono font-bold text-[#132243] tabular-nums">
                      {formatINR(c.amountPaid)}
                    </td>
                    <td className="px-4 py-3.5">
                      {c.paymentProof ? (
                        <a
                          href={c.paymentProof}
                          target="_blank"
                          rel="noreferrer"
                          className="glass-subtle inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-[#2477FB]"
                        >
                          <ExternalLink className="h-3 w-3" />
                          View Proof
                        </a>
                      ) : (
                        "--"
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {c.status === "PAYMENT_SUBMITTED" && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={Boolean(pendingActionById[c.id])}
                            onClick={() => void handleApproveProof(c.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white disabled:opacity-65 cursor-pointer"
                          >
                            {pendingActionById[c.id] === "approve" ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            )}
                            {pendingActionById[c.id] === "approve"
                              ? "Approving..."
                              : "Approve & Credit"}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(pendingActionById[c.id])}
                            onClick={() => setRejectConfId(c.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 font-semibold text-white disabled:opacity-65 cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === "client-withdrawals" ? (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#132243]/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3.5 font-semibold">Withdrawal ID</th>
                  <th className="px-4 py-3.5 font-semibold">Client</th>
                  <th className="px-4 py-3.5 font-semibold">Requested Amt</th>
                  <th className="px-4 py-3.5 font-semibold">Destination</th>
                  <th className="px-4 py-3.5 font-semibold">Status</th>
                  <th className="px-4 py-3.5 text-right font-semibold">Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/6">
                {clientWithdrawals.map((cw) => (
                  <tr key={cw.id} className="hover:bg-white/45">
                    <td className="px-4 py-3.5 font-mono font-semibold text-[#132243]">
                      {cw.withdrawalId}
                      <div className="font-sans text-[11px] font-normal text-slate-500">
                        {formatDateTime(cw.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[#132243]/90">
                        {cw.client ? `${cw.client.firstName} ${cw.client.lastName}` : "--"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {cw.client?.email}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono font-bold text-[#132243] tabular-nums">
                      {formatINR(cw.amount)}
                    </td>
                    <td className="px-4 py-3.5 text-[11px] text-slate-700 capitalize">
                      {cw.destinationType}:{" "}
                      {String(
                        cw.destinationDetails?.bankName ||
                          cw.destinationDetails?.walletName ||
                          "--"
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={cw.status} />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleOpenClientWithdrawal(cw.id)}
                        className="rounded-xl bg-[#132243] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D3566]"
                      >
                        {cw.status === "PENDING_ADMIN_PAYMENT"
                          ? "Process & Deduct Comm."
                          : "Inspect Receipt"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === "vendor-withdrawals" ? (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#132243]/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3.5 font-semibold">Withdrawal / Date</th>
                  <th className="px-4 py-3.5 font-semibold">Vendor & Balance</th>
                  <th className="px-4 py-3.5 font-semibold">Silver V & Eligibility</th>
                  <th className="px-4 py-3.5 font-semibold">Requested</th>
                  <th className="px-4 py-3.5 font-semibold">Bank / Destination</th>
                  <th className="px-4 py-3.5 font-semibold">Status</th>
                  <th className="px-4 py-3.5 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/6">
                {vendorWithdrawals.map((vw) => {
                  const silverCount =
                    vw.vendorSilverVAchievementCount ??
                    vw.vendor?.silverVAchievementCount ??
                    0;
                  const isEligible =
                    vw.vendorIsWithdrawalEligible ??
                    Boolean(vw.vendor?.isWithdrawalEligible) ??
                    silverCount >= 2;
                  const availableBalance =
                    vw.vendorAvailableBalance ??
                    vw.vendor?.financialWallet?.commissionBalance ??
                    0;
                  const commissionWallet =
                    vw.vendorCommissionBalance ??
                    vw.vendor?.financialWallet?.commissionBalance ??
                    0;
                  const destBank = String(
                    vw.destinationDetails?.bankName ||
                      vw.destinationDetails?.walletName ||
                      vw.vendor?.bankAccounts?.[0]?.bankName ||
                      "--"
                  );
                  const destAccount = String(
                    vw.destinationDetails?.accountNumber ||
                      vw.destinationDetails?.walletId ||
                      vw.vendor?.bankAccounts?.[0]?.accountNumber ||
                      ""
                  );
                  const destIfsc = String(
                    vw.destinationDetails?.ifscCode ||
                      vw.vendor?.bankAccounts?.[0]?.ifscCode ||
                      ""
                  );
                  const adminReason = String(
                    (vw.adminPaymentDetails as { rejectionReason?: string } | null)
                      ?.rejectionReason ||
                      (vw.vendorConfirmation as { rejectionReason?: string } | null)
                        ?.rejectionReason ||
                      ""
                  );

                  return (
                    <tr key={vw.id} className="hover:bg-white/45">
                      <td className="px-4 py-3.5">
                        <div className="font-mono font-semibold text-[#132243]">
                          {vw.withdrawalId}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatDateTime(vw.createdAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-[#132243]/90">
                          {vw.vendor ? `${vw.vendor.firstName} ${vw.vendor.lastName}` : "--"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {vw.vendor?.email}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-700">
                          Avail: {formatINR(availableBalance)} • Comm:{" "}
                          {formatINR(commissionWallet)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col gap-1 items-start">
                          <StatusBadge status={isEligible ? "eligible" : "locked"} />
                          <span className="font-mono text-[11px] font-semibold text-slate-700">
                            Silver V: {Math.min(2, silverCount)}/2
                            {silverCount > 2 ? ` (${silverCount} lifetime)` : ""}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono font-bold text-[#132243] tabular-nums">
                        {formatINR(vw.amount)}
                      </td>
                      <td className="px-4 py-3.5 text-[11px] text-slate-700">
                        <div className="font-semibold text-[#132243]/90 capitalize">
                          {vw.destinationType}: {destBank}
                        </div>
                        {destAccount ? (
                          <div className="font-mono text-slate-500">
                            {destAccount}
                            {destIfsc ? ` · ${destIfsc}` : ""}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={vw.status} />
                        {adminReason ? (
                          <div className="mt-1 max-w-[170px] text-[10.5px] text-rose-700 truncate">
                            {adminReason}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        {vw.status === "PENDING_ADMIN_PAYMENT" && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setVwPayId(vw.id)}
                              className="rounded-xl bg-[#132243] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1D3566]"
                            >
                              Send Payout
                            </button>
                            <button
                              type="button"
                              onClick={() => setVwRejectId(vw.id)}
                              className="rounded-xl bg-rose-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {vendorWithdrawals.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No vendor withdrawal requests found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#132243]/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3.5 font-semibold">Destination</th>
                  <th className="px-4 py-3.5 font-semibold">Country</th>
                  <th className="px-4 py-3.5 font-semibold">Account / VPA</th>
                  <th className="px-4 py-3.5 font-semibold">Status</th>
                  <th className="px-4 py-3.5 text-right font-semibold">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/6">
                {destinations.map((d) => (
                  <tr key={d.id} className="hover:bg-white/45">
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[#132243] flex items-center gap-1.5">
                        <Landmark className="h-3.5 w-3.5 text-[#2477FB]" />
                        {d.name}
                      </div>
                      <span className="text-[11px] text-slate-500 uppercase">
                        {d.type}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      {d.countryName || "--"} ({d.countryIso || "--"})
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[11px] text-slate-700">
                      {d.type === "bank"
                        ? [
                            d.bankName,
                            d.accountNumber,
                            d.ifscCode ? `IFSC: ${d.ifscCode}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "--"
                        : [d.walletName, d.walletId].filter(Boolean).join(" · ") ||
                          "--"}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={d.isActive ? "active" : "inactive"} />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditDestinationModal(d)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#2477FB]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[#2477FB] hover:bg-[#2477FB]/20"
                          title="Edit bank or wallet details"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit Details
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(pendingActionById[d.id])}
                          onClick={async () => {
                            await dispatch(toggleDestinationThunk(d.id));
                          }}
                          className="glass-subtle rounded-lg p-1.5 text-slate-700 disabled:opacity-60 cursor-pointer"
                          title="Toggle active"
                        >
                          {pendingActionById[d.id] === "toggle" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Power className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(pendingActionById[d.id])}
                          onClick={async () => {
                            const res = await dispatch(deleteDestinationThunk(d.id));
                            if (deleteDestinationThunk.fulfilled.match(res)) {
                              setToast({ tone: "success", message: "Destination deleted." });
                            }
                          }}
                          className="rounded-lg bg-rose-500/12 p-1.5 text-rose-700 disabled:opacity-60 cursor-pointer"
                          title="Delete destination"
                        >
                          {pendingActionById[d.id] === "delete" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Respond to Top-Up Request (Country Scoped + Split Amount) */}
      {respondTargetTopUp && (
        <RespondTopUpModal
          key={respondTargetTopUp.id}
          topUp={respondTargetTopUp}
          mutating={pendingActionById[respondTargetTopUp.id] === "respond"}
          onClose={() => setRespondTargetTopUp(null)}
          onSubmit={handleRespondTopUp}
        />
      )}

      {/* Modal: Reject Proof */}
      {rejectConfId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#132243]/40 p-4 backdrop-blur-xs">
          <div className="glass-panel-elevated max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl p-5 sm:p-6 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-[#132243]">
              Reject Top-Up Confirmation Proof
            </h3>
            <textarea
              rows={3}
              value={rejectConfReason}
              onChange={(e) => setRejectConfReason(e.target.value)}
              placeholder="Rejection reason (e.g., UTR mismatch / unclear slip)..."
              className="w-full rounded-xl border border-[#132243]/12 bg-white p-3 text-[#132243]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectConfId(null)}
                className="glass-subtle rounded-xl px-4 py-2 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  pendingActionById[rejectConfId] === "reject" ||
                  !rejectConfReason.trim()
                }
                onClick={() => void handleRejectProof()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {pendingActionById[rejectConfId] === "reject" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                {pendingActionById[rejectConfId] === "reject"
                  ? "Rejecting..."
                  : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Send Vendor Withdrawal Payment */}
      {vwPayId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#132243]/40 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleSendVendorWithdrawal(e)}
            className="glass-panel-elevated max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl p-5 sm:p-6 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-[#132243]">
              Submit Vendor Withdrawal Payout Proof
            </h3>
            <input
              required
              value={vwUtr}
              onChange={(e) => setVwUtr(e.target.value)}
              placeholder="Bank UTR / Transaction Reference ID"
              className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono text-[#132243]"
            />
            <input
              value={vwNotes}
              onChange={(e) => setVwNotes(e.target.value)}
              placeholder="Admin notes (optional)"
              className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 text-[#132243]"
            />
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Payment Proof Image (Cloudinary)
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setVwFile(e.target.files?.[0] || null)}
                className="w-full text-slate-700"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVwPayId(null)}
                className="glass-subtle rounded-xl px-4 py-2 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={pendingActionById[vwPayId] === "payout"}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-4 py-2 font-semibold text-white disabled:opacity-60 cursor-pointer"
              >
                {pendingActionById[vwPayId] === "payout" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                {pendingActionById[vwPayId] === "payout"
                  ? "Submitting..."
                  : "Submit Payout"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Reject Vendor Withdrawal */}
      {vwRejectId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#132243]/40 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleRejectVendorWithdrawal(e)}
            className="glass-panel-elevated max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl p-5 sm:p-6 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-[#132243]">
              Reject Vendor Withdrawal Request
            </h3>
            <textarea
              required
              rows={3}
              value={vwRejectReason}
              onChange={(e) => setVwRejectReason(e.target.value)}
              placeholder="Provide reason for rejecting withdrawal..."
              className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 text-[#132243]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setVwRejectId(null);
                  setVwRejectReason("");
                }}
                className="glass-subtle rounded-xl px-4 py-2 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  pendingActionById[vwRejectId] === "reject" ||
                  !vwRejectReason.trim()
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {pendingActionById[vwRejectId] === "reject" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                {pendingActionById[vwRejectId] === "reject"
                  ? "Rejecting..."
                  : "Confirm Rejection"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Create / Edit Company Payment Destination */}
      {destModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#132243]/40 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleSaveDestination(e)}
            className="glass-panel-elevated max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#132243]">
                {editingDest
                  ? `Edit Company Destination · ${editingDest.name}`
                  : "Create Company Payment Destination"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setDestModalOpen(false);
                  setEditingDest(null);
                }}
                className="rounded-lg p-1 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Destination Type
                </label>
                <select
                  value={destForm.type}
                  onChange={(e) => setDestForm({ ...destForm, type: e.target.value })}
                  className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2"
                >
                  <option value="bank">Bank Account</option>
                  <option value="wallet">Wallet / UPI</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Display Name *
                </label>
                <input
                  required
                  placeholder="Display Name"
                  value={destForm.name}
                  onChange={(e) => setDestForm({ ...destForm, name: e.target.value })}
                  className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2"
                />
              </div>

              {destForm.type === "bank" ? (
                <>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      Bank Name *
                    </label>
                    <input
                      required
                      placeholder="Bank Name"
                      value={destForm.bankName}
                      onChange={(e) =>
                        setDestForm({ ...destForm, bankName: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      Account Holder Name *
                    </label>
                    <input
                      required
                      placeholder="Account Holder Name"
                      value={destForm.accountHolderName}
                      onChange={(e) =>
                        setDestForm({
                          ...destForm,
                          accountHolderName: e.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      Account Number *
                    </label>
                    <input
                      required
                      placeholder="Account Number"
                      value={destForm.accountNumber}
                      onChange={(e) =>
                        setDestForm({ ...destForm, accountNumber: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      IFSC / SWIFT / Routing Code *
                    </label>
                    <input
                      required
                      placeholder="IFSC / SWIFT Code"
                      value={destForm.ifscCode}
                      onChange={(e) =>
                        setDestForm({
                          ...destForm,
                          ifscCode: e.target.value.toUpperCase(),
                        })
                      }
                      className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      Branch Name
                    </label>
                    <input
                      placeholder="Branch Name (optional)"
                      value={destForm.branchName}
                      onChange={(e) =>
                        setDestForm({ ...destForm, branchName: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      Wallet Provider Name *
                    </label>
                    <input
                      required
                      placeholder="Wallet Name (e.g. GPay, Paytm, PhonePe)"
                      value={destForm.walletName}
                      onChange={(e) =>
                        setDestForm({ ...destForm, walletName: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      Wallet ID / UPI / VPA *
                    </label>
                    <input
                      required
                      placeholder="Wallet / UPI ID"
                      value={destForm.walletId}
                      onChange={(e) =>
                        setDestForm({ ...destForm, walletId: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Country Name
                </label>
                <input
                  placeholder="Country Name"
                  value={destForm.countryName}
                  onChange={(e) =>
                    setDestForm({ ...destForm, countryName: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Country ISO
                </label>
                <input
                  placeholder="ISO (e.g. IN, US)"
                  value={destForm.countryIso}
                  onChange={(e) =>
                    setDestForm({
                      ...destForm,
                      countryIso: e.target.value.toUpperCase(),
                    })
                  }
                  className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Min Amount (₹)
                </label>
                <input
                  type="number"
                  min="1"
                  value={destForm.minAmount}
                  onChange={(e) =>
                    setDestForm({ ...destForm, minAmount: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Max Amount (₹)
                </label>
                <input
                  type="number"
                  min="1"
                  value={destForm.maxAmount}
                  onChange={(e) =>
                    setDestForm({ ...destForm, maxAmount: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Daily Limit (₹)
                </label>
                <input
                  type="number"
                  min="1"
                  value={destForm.dailyLimit}
                  onChange={(e) =>
                    setDestForm({ ...destForm, dailyLimit: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold text-slate-700">
                  Payment Instructions for Vendors
                </label>
                <textarea
                  rows={2}
                  placeholder="Optional payment instructions shown to vendors..."
                  value={destForm.instructions}
                  onChange={(e) =>
                    setDestForm({ ...destForm, instructions: e.target.value })
                  }
                  className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2"
                />
              </div>
            </div>

            {destForm.type === "wallet" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700">
                    Wallet QR Image (Optional)
                  </label>
                  {editingDest?.qrCode && (
                    <a
                      href={editingDest.qrCode}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#2477FB] hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" /> View Current QR
                    </a>
                  )}
                </div>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setDestQrFile(e.target.files?.[0] || null)}
                  className="w-full"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setDestModalOpen(false);
                  setEditingDest(null);
                }}
                className="glass-subtle rounded-xl px-4 py-2 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingDestination}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#132243] px-4 py-2 font-semibold text-white disabled:opacity-60 cursor-pointer"
              >
                {savingDestination ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                {savingDestination
                  ? editingDest
                    ? "Saving..."
                    : "Creating..."
                  : editingDest
                    ? "Save Changes"
                    : "Create Destination"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Client Withdrawal Settlement & Commission Drawer */}
      {(selectedClientWithdrawal || detailLoading) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#132243]/35 backdrop-blur-xs">
          <div className="glass-panel-elevated h-full w-full max-w-2xl overflow-y-auto p-6 space-y-5 text-xs">
            <div className="flex items-center justify-between border-b border-[#132243]/10 pb-4">
              <h2 className="text-base font-bold text-[#132243]">
                Client Withdrawal Settlement
              </h2>
              <button
                type="button"
                onClick={() => dispatch(clearSelectedClientWithdrawal())}
                className="rounded-xl p-2 text-slate-500 hover:bg-[#76AFF7]/12"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {detailLoading || !selectedClientWithdrawal ? (
              <DetailDrawerSkeleton />
            ) : (
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-mono text-sm font-bold text-[#132243]">
                      {selectedClientWithdrawal.withdrawal.withdrawalId}
                    </p>
                    <p className="text-slate-600">
                      {selectedClientWithdrawal.withdrawal.client?.firstName}{" "}
                      {selectedClientWithdrawal.withdrawal.client?.lastName} (
                      {selectedClientWithdrawal.withdrawal.client?.email})
                    </p>
                  </div>
                  <StatusBadge status={selectedClientWithdrawal.withdrawal.status} />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="glass-subtle rounded-xl p-3">
                    <span className="text-[11px] text-slate-500">Requested Amt</span>
                    <p className="mt-1 font-mono text-sm font-bold text-[#132243]">
                      {formatINR(selectedClientWithdrawal.withdrawal.amount)}
                    </p>
                  </div>
                  <div className="glass-subtle rounded-xl p-3">
                    <span className="text-[11px] text-slate-500">
                      Vendor Comm. Generated
                    </span>
                    <p className="mt-1 font-mono text-sm font-bold text-[#2477FB]">
                      {formatINR(
                        selectedClientWithdrawal.clientFinancials
                          .totalVendorCommission
                      )}
                    </p>
                  </div>
                  <div className="glass-subtle rounded-xl p-3">
                    <span className="text-[11px] text-slate-500">Client Balance</span>
                    <p className="mt-1 font-mono text-sm font-bold text-emerald-700">
                      {formatINR(
                        selectedClientWithdrawal.clientFinancials.currentBalance
                      )}
                    </p>
                  </div>
                </div>

                {selectedClientWithdrawal.withdrawal.status === "PENDING_ADMIN_PAYMENT" && (
                  <form
                    onSubmit={(e) => void handleSendClientWithdrawal(e)}
                    className="glass-subtle rounded-2xl p-4 space-y-3"
                  >
                    <h4 className="font-bold text-[#132243]">
                      Commission Deduction & Payout Proof
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-semibold text-slate-700">
                          Admin Commission (%)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={cwAdminCommPct}
                          onChange={(e) => setCwAdminCommPct(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono"
                        />
                      </div>
                      <div>
                        <label className="font-semibold text-slate-700">
                          Vendor Comm. Deducted (₹)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={cwVendorCommOverride}
                          onChange={(e) => setCwVendorCommOverride(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl bg-white/80 p-3 font-mono flex flex-wrap items-center justify-between gap-2">
                      <span className="font-sans font-semibold text-slate-700">
                        Calculated Net Paid to Client:
                      </span>
                      <span className="font-bold text-emerald-700">
                        {formatINR(
                          Math.max(
                            0,
                            selectedClientWithdrawal.withdrawal.amount -
                              (selectedClientWithdrawal.withdrawal.amount *
                                Number(cwAdminCommPct || 0)) /
                                100 -
                              Number(cwVendorCommOverride || 0)
                          )
                        )}
                      </span>
                    </div>

                    <input
                      required
                      value={cwUtr}
                      onChange={(e) => setCwUtr(e.target.value)}
                      placeholder="Bank Reference / UTR Number"
                      className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2 font-mono"
                    />
                    <input
                      value={cwNotes}
                      onChange={(e) => setCwNotes(e.target.value)}
                      placeholder="Admin payout remarks"
                      className="w-full rounded-xl border border-[#132243]/12 bg-white px-3 py-2"
                    />
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setCwFile(e.target.files?.[0] || null)}
                      className="w-full"
                    />
                    <button
                      type="submit"
                      disabled={
                        pendingActionById[
                          selectedClientWithdrawal.withdrawal.id
                        ] === "payout"
                      }
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#132243] px-4 py-2.5 font-semibold text-white hover:bg-[#1D3566] disabled:opacity-60 cursor-pointer"
                    >
                      {pendingActionById[
                        selectedClientWithdrawal.withdrawal.id
                      ] === "payout" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : null}
                      {pendingActionById[
                        selectedClientWithdrawal.withdrawal.id
                      ] === "payout"
                        ? "Submitting Settlement..."
                        : "Send Payout Proof"}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminPaymentsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={7} cols={6} />}>
      <PaymentsContent />
    </Suspense>
  );
}
