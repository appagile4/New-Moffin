"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Landmark,
  Pencil,
  Plus,
  Power,
  Send,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { DetailDrawerSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { RespondTopUpModal } from "@/components/payments/RespondTopUpModal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToastBanner } from "@/components/ui/ToastBanner";
import { useAdminRealtimeRefresh } from "@/hooks/useAdminRealtimeRefresh";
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
} from "@/store/slices/paymentsSlice";

type TabKey =
  | "topups"
  | "confirmations"
  | "client-withdrawals"
  | "vendor-withdrawals"
  | "destinations";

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
    loading,
    detailLoading,
    mutating,
    error,
  } = useAppSelector((state) => state.payments);

  const [statusFilter, setStatusFilter] = useState("all");
  const [destSearch, setDestSearch] = useState("");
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
    (silent = false) => {
      if (tab === "topups") {
        void dispatch(fetchTopUpsThunk({ status: statusFilter, silent }));
      } else if (tab === "confirmations") {
        void dispatch(fetchConfirmationsThunk({ status: statusFilter, silent }));
      } else if (tab === "client-withdrawals") {
        void dispatch(fetchClientWithdrawalsThunk({ status: statusFilter, silent }));
      } else if (tab === "vendor-withdrawals") {
        void dispatch(fetchVendorWithdrawalsThunk({ status: statusFilter, silent }));
      } else {
        void dispatch(fetchDestinationsThunk({ search: destSearch, limit: 50, silent }));
      }
    },
    [dispatch, tab, statusFilter, destSearch]
  );

  useEffect(() => {
    loadTab();
  }, [loadTab]);

  useAdminRealtimeRefresh(
    [
      "topup:updated",
      "confirmation:updated",
      "destination:updated",
      "withdrawal:updated",
    ],
    () => {
      loadTab(true);
      if (tab === "client-withdrawals" && selectedClientWithdrawal?.withdrawal?.id) {
        void dispatch(
          fetchClientWithdrawalDetailThunk({
            id: selectedClientWithdrawal.withdrawal.id,
            silent: true,
          })
        );
      }
    }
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
      loadTab();
    }
  };

  const handleApproveProof = async (id: string) => {
    const res = await dispatch(approveConfirmationThunk(id));
    if (approveConfirmationThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: "Payment proof approved. Vendor wallet and monthly tier updated.",
      });
      loadTab();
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
      loadTab();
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
      loadTab();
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
      loadTab();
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
      loadTab();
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
        loadTab();
      }
      return;
    }

    const res = await dispatch(createDestinationThunk(fd));
    if (createDestinationThunk.fulfilled.match(res)) {
      setToast({ tone: "success", message: "Company payment destination created." });
      setDestModalOpen(false);
      setDestQrFile(null);
      loadTab();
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
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-600 hover:bg-white/70"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "destinations" && (
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={destSearch}
              onChange={(e) => setDestSearch(e.target.value)}
              placeholder="Search bank, wallet, country..."
              className="rounded-xl border border-slate-900/12 bg-white/75 px-3 py-2 text-xs text-slate-900"
            />
            <button
              type="button"
              onClick={openCreateDestinationModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Destination
            </button>
          </div>
        )}
      </div>

      {/* Content Area */}
      {loading ? (
        <TableSkeleton rows={7} cols={6} />
      ) : tab === "topups" ? (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-900/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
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
                    <td className="px-4 py-3.5 font-mono font-semibold text-slate-900">
                      {tu.topUpId}
                      <div className="font-sans text-[11px] font-normal text-slate-500">
                        {formatDateTime(tu.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {tu.vendor
                          ? `${tu.vendor.firstName} ${tu.vendor.lastName}`
                          : "--"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {tu.vendor?.email}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums">
                      <div className="font-bold text-slate-900">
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
                          className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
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
                <tr className="border-b border-slate-900/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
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
                      <div className="font-mono font-semibold text-slate-900">
                        {c.confirmationId}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        UTR: {c.transactionId}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-800">
                        {c.vendor ? `${c.vendor.firstName} ${c.vendor.lastName}` : "--"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {c.vendor?.email}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono font-bold text-slate-900 tabular-nums">
                      {formatINR(c.amountPaid)}
                    </td>
                    <td className="px-4 py-3.5">
                      {c.paymentProof ? (
                        <a
                          href={c.paymentProof}
                          target="_blank"
                          rel="noreferrer"
                          className="glass-subtle inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-indigo-700"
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
                            disabled={mutating}
                            onClick={() => void handleApproveProof(c.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve & Credit
                          </button>
                          <button
                            type="button"
                            disabled={mutating}
                            onClick={() => setRejectConfId(c.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 font-semibold text-white"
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
                <tr className="border-b border-slate-900/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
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
                    <td className="px-4 py-3.5 font-mono font-semibold text-slate-900">
                      {cw.withdrawalId}
                      <div className="font-sans text-[11px] font-normal text-slate-500">
                        {formatDateTime(cw.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-800">
                        {cw.client ? `${cw.client.firstName} ${cw.client.lastName}` : "--"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {cw.client?.email}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono font-bold text-slate-900 tabular-nums">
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
                        className="rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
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
                <tr className="border-b border-slate-900/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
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
                        <div className="font-mono font-semibold text-slate-900">
                          {vw.withdrawalId}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatDateTime(vw.createdAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-800">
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
                      <td className="px-4 py-3.5 font-mono font-bold text-slate-900 tabular-nums">
                        {formatINR(vw.amount)}
                      </td>
                      <td className="px-4 py-3.5 text-[11px] text-slate-700">
                        <div className="font-semibold text-slate-800 capitalize">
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
                              className="rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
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
                <tr className="border-b border-slate-900/10 bg-white/40 text-[11px] uppercase tracking-wider text-slate-500">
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
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <Landmark className="h-3.5 w-3.5 text-indigo-700" />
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
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/12 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-500/20"
                          title="Edit bank or wallet details"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit Details
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await dispatch(toggleDestinationThunk(d.id));
                            loadTab();
                          }}
                          className="glass-subtle rounded-lg p-1.5 text-slate-700"
                          title="Toggle active"
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await dispatch(deleteDestinationThunk(d.id));
                            loadTab();
                          }}
                          className="rounded-lg bg-rose-500/12 p-1.5 text-rose-700"
                          title="Delete destination"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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
          mutating={mutating}
          onClose={() => setRespondTargetTopUp(null)}
          onSubmit={handleRespondTopUp}
        />
      )}

      {/* Modal: Reject Proof */}
      {rejectConfId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="glass-panel-elevated max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl p-5 sm:p-6 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900">
              Reject Top-Up Confirmation Proof
            </h3>
            <textarea
              rows={3}
              value={rejectConfReason}
              onChange={(e) => setRejectConfReason(e.target.value)}
              placeholder="Rejection reason (e.g., UTR mismatch / unclear slip)..."
              className="w-full rounded-xl border border-slate-900/12 bg-white p-3 text-slate-900"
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
                disabled={mutating || !rejectConfReason.trim()}
                onClick={() => void handleRejectProof()}
                className="rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Send Vendor Withdrawal Payment */}
      {vwPayId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleSendVendorWithdrawal(e)}
            className="glass-panel-elevated max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl p-5 sm:p-6 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">
              Submit Vendor Withdrawal Payout Proof
            </h3>
            <input
              required
              value={vwUtr}
              onChange={(e) => setVwUtr(e.target.value)}
              placeholder="Bank UTR / Transaction Reference ID"
              className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2 font-mono text-slate-900"
            />
            <input
              value={vwNotes}
              onChange={(e) => setVwNotes(e.target.value)}
              placeholder="Admin notes (optional)"
              className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2 text-slate-900"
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
                disabled={mutating}
                className="rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white"
              >
                {mutating ? "Submitting..." : "Submit Payout"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Reject Vendor Withdrawal */}
      {vwRejectId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleRejectVendorWithdrawal(e)}
            className="glass-panel-elevated max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl p-5 sm:p-6 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">
              Reject Vendor Withdrawal Request
            </h3>
            <textarea
              required
              rows={3}
              value={vwRejectReason}
              onChange={(e) => setVwRejectReason(e.target.value)}
              placeholder="Provide reason for rejecting withdrawal..."
              className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2 text-slate-900"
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
                disabled={mutating || !vwRejectReason.trim()}
                className="rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {mutating ? "Rejecting..." : "Confirm Rejection"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Create / Edit Company Payment Destination */}
      {destModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleSaveDestination(e)}
            className="glass-panel-elevated max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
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
                  className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2"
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
                  className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2"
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
                      className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2"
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
                      className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2"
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
                      className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2 font-mono"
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
                      className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2 font-mono"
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
                      className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2"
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
                      className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2"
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
                      className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2 font-mono"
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
                  className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2"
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
                  className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2 font-mono"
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
                  className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2 font-mono"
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
                  className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2 font-mono"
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
                  className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2 font-mono"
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
                  className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2"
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
                      className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline"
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
                disabled={mutating}
                className="rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white"
              >
                {mutating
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
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-xs">
          <div className="glass-panel-elevated h-full w-full max-w-2xl overflow-y-auto p-6 space-y-5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-900/10 pb-4">
              <h2 className="text-base font-bold text-slate-900">
                Client Withdrawal Settlement
              </h2>
              <button
                type="button"
                onClick={() => dispatch(clearSelectedClientWithdrawal())}
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-900/5"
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
                    <p className="font-mono text-sm font-bold text-slate-900">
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
                    <p className="mt-1 font-mono text-sm font-bold text-slate-900">
                      {formatINR(selectedClientWithdrawal.withdrawal.amount)}
                    </p>
                  </div>
                  <div className="glass-subtle rounded-xl p-3">
                    <span className="text-[11px] text-slate-500">
                      Vendor Comm. Generated
                    </span>
                    <p className="mt-1 font-mono text-sm font-bold text-indigo-700">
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
                    <h4 className="font-bold text-slate-900">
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
                          className="mt-1 w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2 font-mono"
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
                          className="mt-1 w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2 font-mono"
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
                      className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2 font-mono"
                    />
                    <input
                      value={cwNotes}
                      onChange={(e) => setCwNotes(e.target.value)}
                      placeholder="Admin payout remarks"
                      className="w-full rounded-xl border border-slate-900/12 bg-white px-3 py-2"
                    />
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setCwFile(e.target.files?.[0] || null)}
                      className="w-full"
                    />
                    <button
                      type="submit"
                      disabled={mutating}
                      className="w-full rounded-xl bg-slate-900 px-4 py-2.5 font-semibold text-white hover:bg-slate-800"
                    >
                      {mutating ? "Submitting Settlement..." : "Send Payout Proof"}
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
