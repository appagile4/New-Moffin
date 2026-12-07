"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  Eye,
  ImagePlus,
  Loader2,
  Megaphone,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Smartphone,
  Sparkles,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { DetailDrawerSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ToastBanner } from "@/components/ui/ToastBanner";
import { useAdminRealtimeRefresh } from "@/hooks/useAdminRealtimeRefresh";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { formatDateTime } from "@/lib/apiClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  cancelBroadcastThunk,
  checkBroadcastReceiptsThunk,
  clearSelectedBroadcastDetail,
  createBroadcastThunk,
  fetchBroadcastDetailThunk,
  fetchBroadcastRecipientsThunk,
  fetchBroadcastsThunk,
  retryBroadcastThunk,
  uploadBroadcastImageThunk,
} from "@/store/slices/notificationsSlice";
import type {
  BroadcastAudienceType,
  BroadcastNotificationRecord,
  BroadcastType,
} from "@/types/api";

const BROADCAST_TYPES: Array<{ value: BroadcastType; label: string }> = [
  { value: "GENERAL_ANNOUNCEMENT", label: "General Announcement" },
  { value: "IMPORTANT_UPDATE", label: "Important Platform Update" },
  { value: "MAINTENANCE_ALERT", label: "Maintenance Alert" },
  { value: "PROMOTIONAL_NOTIFICATION", label: "Promotional / Offer" },
  { value: "WALLET_INFORMATION", label: "Wallet & Payout Notice" },
  { value: "ACCOUNT_UPDATE", label: "Account & KYC Update" },
  { value: "SYSTEM_NOTIFICATION", label: "System Notification" },
];

const AUDIENCE_TYPES: Array<{
  value: BroadcastAudienceType;
  label: string;
  description: string;
}> = [
  { value: "ALL_VENDORS", label: "All Active Vendors", description: "Every active vendor account" },
  { value: "ALL_CLIENTS", label: "All Active Clients", description: "Every active client account" },
  { value: "ALL_USERS", label: "All Vendors & Clients", description: "Entire Mofinn user base" },
  { value: "SPECIFIC_VENDOR", label: "Single Vendor", description: "Pick 1 specific vendor" },
  { value: "SPECIFIC_CLIENT", label: "Single Client", description: "Pick 1 specific client" },
  { value: "MULTIPLE_USERS", label: "Multiple Selected Users", description: "Multi-select vendors & clients" },
  { value: "FILTERED_USERS", label: "Filtered Audience", description: "Target by status, KYC, tier, eligibility" },
];

const DEEP_LINK_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Auto (match notification type)" },
  { value: "/(vendor)/dashboard", label: "Vendor Dashboard" },
  { value: "/(vendor)/statement", label: "Vendor Statement & Wallet" },
  { value: "/Screens/vendor/topups", label: "Vendor Top-Ups" },
  { value: "/Screens/vendor/withdrawals", label: "Vendor Withdrawals" },
  { value: "/Screens/vendor/tiers", label: "Tier Matrix & Silver V" },
  { value: "/Screens/vendor/documents", label: "KYC Documents" },
  { value: "/(vendor)/profile", label: "Account & Payment Methods" },
];

const HISTORY_STATUS_TABS = [
  { key: "all", label: "All" },
  { key: "SENT", label: "Sent" },
  { key: "SCHEDULED", label: "Scheduled" },
  { key: "PROCESSING", label: "Processing" },
  { key: "PARTIALLY_FAILED", label: "Partial Fail" },
  { key: "FAILED", label: "Failed" },
  { key: "CANCELLED", label: "Cancelled" },
];

const QUICK_TEMPLATES: Array<{
  label: string;
  broadcastType: BroadcastType;
  priority: "default" | "high" | "critical";
  title: string;
  message: string;
}> = [
  {
    label: "Important Platform Update",
    broadcastType: "IMPORTANT_UPDATE",
    priority: "high",
    title: "Important Mofinn Platform Update",
    message:
      "We have rolled out faster settlement verification and live push tracking. Please ensure your default payout bank details are up to date.",
  },
  {
    label: "Scheduled Maintenance",
    broadcastType: "MAINTENANCE_ALERT",
    priority: "high",
    title: "Scheduled Maintenance Window",
    message:
      "Mofinn payment rails will undergo scheduled maintenance for 20 minutes tonight. Active balances remain 100% safe and settlements will resume automatically.",
  },
  {
    label: "Tier Milestone Reminder",
    broadcastType: "PROMOTIONAL_NOTIFICATION",
    priority: "default",
    title: "Unlock Silver V Withdrawals Faster",
    message:
      "Complete your verified monthly top-up targets to record lifetime Silver V milestones and enjoy instant commission payout eligibility.",
  },
];

export default function AdminNotificationsPage() {
  const dispatch = useAppDispatch();
  const {
    broadcasts,
    stats,
    pagination,
    selectedDetail,
    recipientVendors,
    recipientClients,
    loading,
    refreshing,
    detailLoading,
    recipientsLoading,
    recipientsRefreshing,
    creatingBroadcast,
    checkingReceipts,
    uploadingImage,
    pendingBroadcastIds,
    error,
  } = useAppSelector((state) => state.notifications);

  // Composer state
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [broadcastType, setBroadcastType] =
    useState<BroadcastType>("GENERAL_ANNOUNCEMENT");
  const [audienceType, setAudienceType] =
    useState<BroadcastAudienceType>("ALL_VENDORS");
  const [priority, setPriority] = useState<"low" | "default" | "high" | "critical">(
    "default"
  );
  const [deepLinkScreen, setDeepLinkScreen] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [deliveryMode, setDeliveryMode] = useState<"now" | "scheduled">("now");
  const [scheduledLocal, setScheduledLocal] = useState("");

  // Specific / multi-user picker state
  const [recipientSearch, setRecipientSearch] = useState("");
  const [selectedVendorIds, setSelectedVendorIds] = useState<string[]>([]);
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);

  // Filtered audience state
  const [filterRole, setFilterRole] = useState<"all" | "vendor" | "client">("vendor");
  const [filterVerification, setFilterVerification] = useState("");
  const [filterActive, setFilterActive] = useState("");
  const [filterEligibility, setFilterEligibility] = useState("");
  const [filterTier, setFilterTier] = useState("");
  const [filterClientStatus, setFilterClientStatus] = useState("");

  // History filters
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebouncedValue(searchQuery, 300);
  const debouncedRecipientSearch = useDebouncedValue(recipientSearch, 250);
  const [page, setPage] = useState(1);

  const [toast, setToast] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  const loadBroadcasts = useCallback(
    (options: { silent?: boolean; force?: boolean } = {}) => {
      return dispatch(
        fetchBroadcastsThunk({
          page,
          limit: 12,
          status: statusFilter,
          type: typeFilter,
          search: debouncedSearch,
          silent: options.silent,
          force: options.force,
        })
      );
    },
    [dispatch, page, statusFilter, typeFilter, debouncedSearch]
  );

  useEffect(() => {
    const promise = loadBroadcasts();
    return () => {
      promise.abort();
    };
  }, [loadBroadcasts]);

  const needsRecipientPicker =
    audienceType === "SPECIFIC_VENDOR" ||
    audienceType === "SPECIFIC_CLIENT" ||
    audienceType === "MULTIPLE_USERS";

  useEffect(() => {
    if (!needsRecipientPicker) return;
    const role =
      audienceType === "SPECIFIC_VENDOR"
        ? "vendor"
        : audienceType === "SPECIFIC_CLIENT"
          ? "client"
          : "all";
    const promise = dispatch(
      fetchBroadcastRecipientsThunk({
        role,
        search: debouncedRecipientSearch,
        limit: 40,
      })
    );
    return () => {
      promise.abort();
    };
  }, [audienceType, debouncedRecipientSearch, dispatch, needsRecipientPicker]);

  useAdminRealtimeRefresh(["broadcast:updated", "notification:new"], () => {
    void loadBroadcasts({ silent: true, force: true });
    if (selectedDetail?.broadcast?.id) {
      void dispatch(
        fetchBroadcastDetailThunk({
          broadcastId: selectedDetail.broadcast.id,
          silent: true,
        })
      );
    }
  });

  const activeToast =
    toast ?? (error ? { tone: "error" as const, message: error } : null);

  const toggleVendorSelection = (id: string) => {
    if (audienceType === "SPECIFIC_VENDOR") {
      setSelectedVendorIds((prev) => (prev.includes(id) ? [] : [id]));
      setSelectedClientIds([]);
      return;
    }
    setSelectedVendorIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleClientSelection = (id: string) => {
    if (audienceType === "SPECIFIC_CLIENT") {
      setSelectedClientIds((prev) => (prev.includes(id) ? [] : [id]));
      setSelectedVendorIds([]);
      return;
    }
    setSelectedClientIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedAudienceSummary = useMemo(() => {
    const found = AUDIENCE_TYPES.find((a) => a.value === audienceType);
    if (audienceType === "MULTIPLE_USERS") {
      return `${selectedVendorIds.length} vendor(s), ${selectedClientIds.length} client(s) selected`;
    }
    if (audienceType === "SPECIFIC_VENDOR") {
      return selectedVendorIds.length
        ? "1 specific vendor selected"
        : "Select 1 vendor below";
    }
    if (audienceType === "SPECIFIC_CLIENT") {
      return selectedClientIds.length
        ? "1 specific client selected"
        : "Select 1 client below";
    }
    return found?.label ?? audienceType;
  }, [audienceType, selectedClientIds.length, selectedVendorIds.length]);

  const handleImageFileChange = async (file: File | null) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setToast({
        tone: "error",
        message: "Broadcast image must be 5 MB or smaller.",
      });
      return;
    }
    const res = await dispatch(uploadBroadcastImageThunk(file));
    if (uploadBroadcastImageThunk.fulfilled.match(res)) {
      setImageUrl(res.payload.imageUrl);
      setToast({
        tone: "success",
        message: "Notification banner image uploaded.",
      });
    }
  };

  const handleSubmitBroadcast = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      setToast({
        tone: "error",
        message: "Please enter both notification title and message.",
      });
      return;
    }

    if (audienceType === "SPECIFIC_VENDOR" && selectedVendorIds.length !== 1) {
      setToast({ tone: "error", message: "Please select exactly 1 vendor." });
      return;
    }
    if (audienceType === "SPECIFIC_CLIENT" && selectedClientIds.length !== 1) {
      setToast({ tone: "error", message: "Please select exactly 1 client." });
      return;
    }
    if (
      audienceType === "MULTIPLE_USERS" &&
      selectedVendorIds.length + selectedClientIds.length === 0
    ) {
      setToast({
        tone: "error",
        message: "Select at least one vendor or client recipient.",
      });
      return;
    }

    let scheduledIso: string | null = null;
    if (deliveryMode === "scheduled") {
      if (!scheduledLocal) {
        setToast({
          tone: "error",
          message: "Select a future date and time for scheduled delivery.",
        });
        return;
      }
      const dt = new Date(scheduledLocal);
      if (Number.isNaN(dt.getTime()) || dt.getTime() <= Date.now()) {
        setToast({
          tone: "error",
          message: "Scheduled delivery time must be in the future.",
        });
        return;
      }
      scheduledIso = dt.toISOString();
    }

    const audienceFilters: Record<string, unknown> = {};
    if (audienceType === "FILTERED_USERS") {
      audienceFilters.targetRole = filterRole;
      if (filterVerification) {
        audienceFilters.verificationStatus = filterVerification;
      }
      if (filterActive === "active") audienceFilters.isActive = true;
      if (filterActive === "inactive") audienceFilters.isActive = false;
      if (filterEligibility === "eligible") {
        audienceFilters.isWithdrawalEligible = true;
      }
      if (filterEligibility === "locked") {
        audienceFilters.isWithdrawalEligible = false;
      }
      if (filterTier) audienceFilters.tierName = filterTier;
      if (filterClientStatus) audienceFilters.clientStatus = filterClientStatus;
    }

    const res = await dispatch(
      createBroadcastThunk({
        title: title.trim(),
        message: message.trim(),
        imageUrl: imageUrl.trim() || null,
        broadcastType,
        audienceType,
        targetVendorIds: selectedVendorIds,
        targetClientIds: selectedClientIds,
        audienceFilters,
        priority,
        deepLinkScreen: deepLinkScreen || null,
        sendNow: deliveryMode === "now",
        scheduledAt: scheduledIso,
      })
    );

    if (createBroadcastThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message:
          res.payload.message ||
          (deliveryMode === "scheduled"
            ? "Broadcast notification scheduled."
            : "Broadcast notification queued and dispatching."),
      });
      setTitle("");
      setMessage("");
      setImageUrl("");
      setSelectedVendorIds([]);
      setSelectedClientIds([]);
      setScheduledLocal("");
      void loadBroadcasts({ silent: true, force: true });
    }
  };

  const handleOpenDetail = (row: BroadcastNotificationRecord) => {
    void dispatch(fetchBroadcastDetailThunk(row.id));
  };

  const handleCancelScheduled = async (id: string) => {
    const res = await dispatch(cancelBroadcastThunk(id));
    if (cancelBroadcastThunk.fulfilled.match(res)) {
      setToast({ tone: "success", message: "Scheduled broadcast cancelled." });
      if (selectedDetail?.broadcast?.id === id) {
        void dispatch(fetchBroadcastDetailThunk({ broadcastId: id, silent: true }));
      }
    }
  };

  const handleRetryFailed = async (id: string) => {
    const res = await dispatch(retryBroadcastThunk(id));
    if (retryBroadcastThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: `Retried ${res.payload.retriedCount} delivery attempts (${res.payload.succeededCount} succeeded).`,
      });
      if (selectedDetail?.broadcast?.id === id) {
        void dispatch(fetchBroadcastDetailThunk({ broadcastId: id, silent: true }));
      }
    }
  };

  const handleCheckReceipts = async () => {
    const res = await dispatch(checkBroadcastReceiptsThunk());
    if (checkBroadcastReceiptsThunk.fulfilled.match(res)) {
      setToast({
        tone: "success",
        message: `Checked ${res.payload.checkedCount} receipts (${res.payload.okCount} delivered, ${res.payload.deactivatedCount} stale tokens deactivated).`,
      });
      void loadBroadcasts({ silent: true, force: true });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#132243]">
            Broadcasts &amp; Push Notifications
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Send real-time Expo/FCM/APNs push alerts and in-app broadcasts to vendors and clients.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={checkingReceipts}
            onClick={() => void handleCheckReceipts()}
            className="glass-subtle inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#132243]/90 hover:bg-white disabled:opacity-60 cursor-pointer"
          >
            {checkingReceipts ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            )}
            {checkingReceipts ? "Syncing..." : "Sync Push Receipts"}
          </button>
          <button
            type="button"
            onClick={() => void loadBroadcasts({ force: true })}
            className="glass-subtle inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#132243]/90 hover:bg-white cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {activeToast && (
        <ToastBanner
          tone={activeToast.tone}
          message={activeToast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: "Total Broadcasts", value: stats.totalBroadcasts, tone: "text-[#132243]" },
          { label: "Scheduled", value: stats.scheduledCount, tone: "text-[#2477FB]" },
          { label: "Recipients Reached", value: stats.totalRecipientsReached, tone: "text-[#132243]" },
          { label: "Push Dispatched", value: stats.successfulDeliveries, tone: "text-emerald-700" },
          { label: "Failed Pushes", value: stats.failedDeliveries, tone: "text-rose-700" },
          { label: "In-App Read Count", value: stats.totalReadCount, tone: "text-[#2477FB]" },
        ].map((metric) => (
          <div key={metric.label} className="glass-panel rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {metric.label}
            </p>
            <p className={`mt-1.5 font-mono text-xl font-extrabold ${metric.tone}`}>
              {metric.value}
            </p>
          </div>
        ))}
      </div>

      {/* Composer + Live Mobile Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <form
          onSubmit={(e) => void handleSubmitBroadcast(e)}
          className="xl:col-span-2 glass-panel rounded-3xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-[#2477FB]/12 flex items-center justify-center">
                <Megaphone className="h-4.5 w-4.5 text-[#2477FB]" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#132243]">
                  Compose Broadcast Notification
                </h2>
                <p className="text-xs text-slate-500">
                  Delivered to in-app inbox, foreground banners, and locked device notification trays
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => {
                    setTitle(tpl.title);
                    setMessage(tpl.message);
                    setBroadcastType(tpl.broadcastType);
                    setPriority(tpl.priority);
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-[#76AFF7]/15 px-2.5 py-1 text-[11px] font-semibold text-[#2477FB] hover:bg-[#76AFF7]/25 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Notification Title *
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Important Settlement Rail Upgrade at 11:30 PM IST"
                className="w-full rounded-xl border border-slate-200 bg-white/80 px-3.5 py-2.5 text-sm text-[#132243] focus:border-[#2477FB] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Message Content *
              </label>
              <textarea
                rows={3}
                required
                maxLength={1000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write a clear message visible in the user's device notification shade and app inbox..."
                className="w-full rounded-xl border border-slate-200 bg-white/80 px-3.5 py-2.5 text-sm text-[#132243] focus:border-[#2477FB] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Broadcast Type
              </label>
              <select
                value={broadcastType}
                onChange={(e) => setBroadcastType(e.target.value as BroadcastType)}
                className="w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-sm text-[#132243] focus:border-[#2477FB] focus:outline-none"
              >
                {BROADCAST_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Target Audience
              </label>
              <select
                value={audienceType}
                onChange={(e) => {
                  const next = e.target.value as BroadcastAudienceType;
                  setAudienceType(next);
                  setSelectedVendorIds([]);
                  setSelectedClientIds([]);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-sm text-[#132243] focus:border-[#2477FB] focus:outline-none"
              >
                {AUDIENCE_TYPES.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label} — {a.description}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Priority Level
              </label>
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(
                    e.target.value as "low" | "default" | "high" | "critical"
                  )
                }
                className="w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-sm text-[#132243] focus:border-[#2477FB] focus:outline-none"
              >
                <option value="low">Low</option>
                <option value="default">Normal (Default)</option>
                <option value="high">High (Instant Wake)</option>
                <option value="critical">Critical Alert</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Deep Link Screen (Tap Destination)
              </label>
              <select
                value={deepLinkScreen}
                onChange={(e) => setDeepLinkScreen(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5 text-sm text-[#132243] focus:border-[#2477FB] focus:outline-none"
              >
                {DEEP_LINK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Optional Rich Banner Image (URL or Upload max 5MB)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="url"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://... (optional image attached to push & in-app card)"
                  className="flex-1 min-w-[220px] rounded-xl border border-slate-200 bg-white/80 px-3.5 py-2 text-sm text-[#132243] focus:border-[#2477FB] focus:outline-none"
                />
                <label className="glass-subtle inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#132243]/90 hover:bg-white cursor-pointer">
                  {uploadingImage ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#2477FB]" />
                  ) : (
                    <ImagePlus className="h-4 w-4 text-[#2477FB]" />
                  )}
                  {uploadingImage ? "Uploading..." : "Upload Image"}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingImage}
                    className="hidden"
                    onChange={(e) =>
                      void handleImageFileChange(e.target.files?.[0] ?? null)
                    }
                  />
                </label>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl("")}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Conditional Recipient Picker */}
          {needsRecipientPicker && (
            <div className="glass-subtle rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#132243] flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-[#2477FB]" />
                  {selectedAudienceSummary}
                  {recipientsRefreshing && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2477FB]">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Updating...
                    </span>
                  )}
                </span>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={recipientSearch}
                    onChange={(e) => setRecipientSearch(e.target.value)}
                    placeholder="Search name or email..."
                    className="rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-[#132243]/90 focus:border-[#2477FB] focus:outline-none"
                  />
                </div>
              </div>

              {recipientsLoading &&
              recipientVendors.length === 0 &&
              recipientClients.length === 0 ? (
                <p className="text-xs text-slate-500">Loading matching users...</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-56 overflow-y-auto pr-1">
                  {audienceType !== "SPECIFIC_CLIENT" && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Vendors ({recipientVendors.length})
                      </p>
                      {recipientVendors.map((v) => {
                        const checked = selectedVendorIds.includes(v.id);
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => toggleVendorSelection(v.id)}
                            className={`w-full text-left rounded-xl border px-3 py-2 text-xs transition cursor-pointer ${
                              checked
                                ? "border-[#2477FB] bg-[#76AFF7]/18 text-[#132243]"
                                : "border-slate-200 bg-white/80 hover:bg-white text-[#132243]/90"
                            }`}
                          >
                            <div className="flex items-center justify-between font-semibold">
                              <span>{v.fullName || v.email}</span>
                              <span>{checked ? "Selected" : v.currentTierDisplayName || "Vendor"}</span>
                            </div>
                            <p className="text-[11px] text-slate-500 truncate">{v.email}</p>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {audienceType !== "SPECIFIC_VENDOR" && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Clients ({recipientClients.length})
                      </p>
                      {recipientClients.map((c) => {
                        const checked = selectedClientIds.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => toggleClientSelection(c.id)}
                            className={`w-full text-left rounded-xl border px-3 py-2 text-xs transition cursor-pointer ${
                              checked
                                ? "border-[#2477FB] bg-[#76AFF7]/18 text-[#132243]"
                                : "border-slate-200 bg-white/80 hover:bg-white text-[#132243]/90"
                            }`}
                          >
                            <div className="flex items-center justify-between font-semibold">
                              <span>{c.fullName || c.email}</span>
                              <span>{checked ? "Selected" : c.status}</span>
                            </div>
                            <p className="text-[11px] text-slate-500 truncate">{c.email}</p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Conditional Filtered Audience Builder */}
          {audienceType === "FILTERED_USERS" && (
            <div className="glass-subtle rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Role Group
                </label>
                <select
                  value={filterRole}
                  onChange={(e) =>
                    setFilterRole(e.target.value as "all" | "vendor" | "client")
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="vendor">Vendors</option>
                  <option value="client">Clients</option>
                  <option value="all">Both Vendors &amp; Clients</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Vendor KYC Status
                </label>
                <select
                  value={filterVerification}
                  onChange={(e) => setFilterVerification(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="">Any KYC Status</option>
                  <option value="approved">Approved Only</option>
                  <option value="pending">Pending Review</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Account Active
                </label>
                <select
                  value={filterActive}
                  onChange={(e) => setFilterActive(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="">Default (Active)</option>
                  <option value="active">Active Only</option>
                  <option value="inactive">Suspended / Inactive</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Withdrawal Eligibility
                </label>
                <select
                  value={filterEligibility}
                  onChange={(e) => setFilterEligibility(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="">Any</option>
                  <option value="eligible">Eligible (2+ Silver V)</option>
                  <option value="locked">Not Yet Eligible</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Vendor Tier Filter
                </label>
                <input
                  type="text"
                  value={filterTier}
                  onChange={(e) => setFilterTier(e.target.value)}
                  placeholder="e.g., Silver V"
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Client Status
                </label>
                <select
                  value={filterClientStatus}
                  onChange={(e) => setFilterClientStatus(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="">Any</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="blocked">Blocked</option>
                </select>
              </div>
            </div>
          )}

          {/* Delivery Mode & Submit */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200/70 pt-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#132243]/90 cursor-pointer">
                <input
                  type="radio"
                  name="deliveryMode"
                  checked={deliveryMode === "now"}
                  onChange={() => setDeliveryMode("now")}
                />
                <Send className="h-3.5 w-3.5 text-[#2477FB]" />
                Send Immediately
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#132243]/90 cursor-pointer">
                <input
                  type="radio"
                  name="deliveryMode"
                  checked={deliveryMode === "scheduled"}
                  onChange={() => setDeliveryMode("scheduled")}
                />
                <CalendarClock className="h-3.5 w-3.5 text-[#2477FB]" />
                Schedule for Later
              </label>

              {deliveryMode === "scheduled" && (
                <input
                  type="datetime-local"
                  value={scheduledLocal}
                  onChange={(e) => setScheduledLocal(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-[#132243]/90"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={creatingBroadcast || uploadingImage}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#2477FB] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#1B66E0] disabled:opacity-60 cursor-pointer"
            >
              {creatingBroadcast ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {deliveryMode === "scheduled"
                    ? "Scheduling..."
                    : "Dispatching..."}
                </>
              ) : deliveryMode === "scheduled" ? (
                <>
                  <CalendarClock className="h-4 w-4" />
                  Schedule Broadcast
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Dispatch Broadcast Now
                </>
              )}
            </button>
          </div>
        </form>

        {/* Live Mobile Notification Preview */}
        <div className="glass-panel rounded-3xl p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                <Smartphone className="h-3.5 w-3.5 text-[#2477FB]" />
                Device Preview
              </span>
              <span className="rounded-full bg-[#76AFF7]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#2477FB] uppercase">
                {priority}
              </span>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#132243]/90">
                  <span className="h-4 w-4 rounded bg-[#2477FB] inline-flex items-center justify-center text-[9px] font-extrabold text-white">
                    M
                  </span>
                  MOFINN · {broadcastType.replace(/_/g, " ")}
                </span>
                <span>now</span>
              </div>

              <p className="text-sm font-bold text-[#132243]">
                {title.trim() || "Notification Title Preview"}
              </p>

              <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
                {message.trim() ||
                  "Your broadcast message will appear here on the user's iOS lock screen, Android notification tray, and Mofinn in-app Notification Center."}
              </p>

              {imageUrl.trim() && (
                <img
                  src={imageUrl.trim()}
                  alt="Notification banner preview"
                  className="h-32 w-full rounded-xl object-cover border border-slate-200"
                />
              )}
            </div>
          </div>

          <div className="glass-subtle rounded-2xl p-3.5 text-xs text-slate-600 space-y-1">
            <p className="font-semibold text-[#132243]/90">Target Summary</p>
            <p>{selectedAudienceSummary}</p>
            {deepLinkScreen && (
              <p className="font-mono text-[11px] text-[#2477FB]">
                Opens screen: {deepLinkScreen}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Broadcast History & Delivery Analytics Table */}
      <div className="glass-panel rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {HISTORY_STATUS_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setStatusFilter(t.key);
                  setPage(1);
                }}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  statusFilter === t.key
                    ? "bg-[#2477FB] text-white"
                    : "glass-subtle text-slate-700 hover:bg-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white/80 px-3 py-1.5 text-xs text-[#132243]/90"
            >
              <option value="all">All Types</option>
              {BROADCAST_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search title or message..."
                className="rounded-xl border border-slate-200 bg-white/80 pl-8 pr-3 py-1.5 text-xs text-[#132243]/90 focus:border-[#2477FB] focus:outline-none"
              />
            </div>

            {refreshing && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#76AFF7]/15 px-2.5 py-1 text-[11px] font-semibold text-[#2477FB]">
                <Loader2 className="h-3 w-3 animate-spin" />
                Updating...
              </span>
            )}
          </div>
        </div>

        {loading && broadcasts.length === 0 ? (
          <TableSkeleton rows={5} />
        ) : broadcasts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 py-12 text-center text-sm text-slate-500">
            No broadcast notifications found for the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="px-3 py-3 font-semibold">Broadcast</th>
                  <th className="px-3 py-3 font-semibold">Audience</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">Delivery Stats</th>
                  <th className="px-3 py-3 font-semibold">Reads</th>
                  <th className="px-3 py-3 font-semibold">Schedule / Sent</th>
                  <th className="px-3 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60">
                {broadcasts.map((row) => {
                  const rowPendingAction = pendingBroadcastIds[row.id];
                  return (
                  <tr key={row.id} className="hover:bg-white/60">
                    <td className="px-3 py-3 max-w-xs">
                      <p className="font-bold text-[#132243] truncate">{row.title}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {row.broadcastType.replace(/_/g, " ")} · Priority {row.priority}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <span className="font-semibold text-[#132243]/90">
                        {row.audienceType.replace(/_/g, " ")}
                      </span>
                      <p className="text-[11px] text-slate-500">
                        {row.totalRecipients} target(s)
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px]">
                      <span className="text-emerald-700 font-bold">
                        {row.successfulDeliveries} sent
                      </span>
                      {" · "}
                      <span className="text-rose-700 font-bold">
                        {row.failedDeliveries} failed
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono font-bold text-[#2477FB]">
                      {row.readCount}
                    </td>
                    <td className="px-3 py-3 text-[11px] text-slate-600">
                      {row.sentAt
                        ? formatDateTime(row.sentAt)
                        : row.scheduledAt
                          ? `Scheduled: ${formatDateTime(row.scheduledAt)}`
                          : formatDateTime(row.createdAt)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(row)}
                          className="glass-subtle inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold text-[#132243]/90 hover:bg-white cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Logs
                        </button>
                        {(row.failedDeliveries > 0 ||
                          row.status === "FAILED" ||
                          row.status === "PARTIALLY_FAILED") && (
                          <button
                            type="button"
                            disabled={Boolean(rowPendingAction)}
                            onClick={() => void handleRetryFailed(row.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60 cursor-pointer"
                          >
                            {rowPendingAction === "retry" ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3.5 w-3.5" />
                            )}
                            {rowPendingAction === "retry" ? "Retrying..." : "Retry"}
                          </button>
                        )}
                        {row.status === "SCHEDULED" && (
                          <button
                            type="button"
                            disabled={Boolean(rowPendingAction)}
                            onClick={() => void handleCancelScheduled(row.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60 cursor-pointer"
                          >
                            {rowPendingAction === "cancel" ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5" />
                            )}
                            {rowPendingAction === "cancel" ? "Cancelling..." : "Cancel"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="glass-subtle rounded-lg px-3 py-1.5 font-semibold disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="glass-subtle rounded-lg px-3 py-1.5 font-semibold disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Broadcast Detail & Delivery Logs Drawer */}
      {(detailLoading || selectedDetail) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-xs">
          <div className="h-full w-full max-w-2xl overflow-y-auto bg-white p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#2477FB]">
                  <Bell className="h-3.5 w-3.5" />
                  Broadcast Delivery Analytics
                </span>
                <h3 className="mt-1 text-lg font-extrabold text-[#132243]">
                  {selectedDetail?.broadcast?.title || "Loading broadcast..."}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => dispatch(clearSelectedBroadcastDetail())}
                className="rounded-xl bg-slate-100 p-2 text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {detailLoading || !selectedDetail ? (
              <DetailDrawerSkeleton />
            ) : (
              <>
                <div className="rounded-2xl bg-[#132243]/[0.03] border border-slate-200 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusBadge status={selectedDetail.broadcast.status} />
                    <span className="text-xs text-slate-500">
                      Created {formatDateTime(selectedDetail.broadcast.createdAt)}
                    </span>
                  </div>
                  <p className="text-sm text-[#132243]/90 whitespace-pre-wrap">
                    {selectedDetail.broadcast.message}
                  </p>
                  {selectedDetail.broadcast.imageUrl && (
                    <img
                      src={selectedDetail.broadcast.imageUrl}
                      alt="Broadcast banner"
                      className="h-40 w-full rounded-xl object-cover border border-slate-200"
                    />
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-2xl border border-slate-200 p-3">
                    <p className="text-[11px] font-semibold text-slate-500">In-App Created</p>
                    <p className="font-mono text-lg font-extrabold text-[#132243]">
                      {selectedDetail.readStats.totalInAppCreated}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 p-3">
                    <p className="text-[11px] font-semibold text-slate-500">Read by Users</p>
                    <p className="font-mono text-lg font-extrabold text-emerald-700">
                      {selectedDetail.readStats.readCount}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 p-3">
                    <p className="text-[11px] font-semibold text-slate-500">Unread</p>
                    <p className="font-mono text-lg font-extrabold text-amber-700">
                      {selectedDetail.readStats.unreadCount}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {Object.entries(selectedDetail.deliveryBreakdown).map(([k, count]) => (
                    <span
                      key={k}
                      className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-[#132243]/90"
                    >
                      <StatusBadge status={k} />
                      <span className="font-mono">{count}</span>
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  {(selectedDetail.broadcast.failedDeliveries > 0 ||
                    selectedDetail.broadcast.status === "FAILED" ||
                    selectedDetail.broadcast.status === "PARTIALLY_FAILED") && (
                    <button
                      type="button"
                      disabled={Boolean(
                        pendingBroadcastIds[selectedDetail.broadcast.id]
                      )}
                      onClick={() =>
                        void handleRetryFailed(selectedDetail.broadcast.id)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
                    >
                      {pendingBroadcastIds[selectedDetail.broadcast.id] ===
                      "retry" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      {pendingBroadcastIds[selectedDetail.broadcast.id] ===
                      "retry"
                        ? "Retrying Failed Pushes..."
                        : "Retry Failed Pushes"}
                    </button>
                  )}
                  {selectedDetail.broadcast.status === "SCHEDULED" && (
                    <button
                      type="button"
                      disabled={Boolean(
                        pendingBroadcastIds[selectedDetail.broadcast.id]
                      )}
                      onClick={() =>
                        void handleCancelScheduled(selectedDetail.broadcast.id)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                    >
                      {pendingBroadcastIds[selectedDetail.broadcast.id] ===
                      "cancel" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      {pendingBroadcastIds[selectedDetail.broadcast.id] ===
                      "cancel"
                        ? "Cancelling..."
                        : "Cancel Scheduled Broadcast"}
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Per-Device Push Delivery Logs ({selectedDetail.deliveryLogs.length})
                  </h4>
                  {selectedDetail.deliveryLogs.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No device delivery attempts recorded yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-[#132243]/[0.03] text-slate-500">
                          <tr>
                            <th className="px-3 py-2 font-semibold">Role / User</th>
                            <th className="px-3 py-2 font-semibold">Platform</th>
                            <th className="px-3 py-2 font-semibold">Status</th>
                            <th className="px-3 py-2 font-semibold">Details</th>
                            <th className="px-3 py-2 font-semibold">Retries</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {selectedDetail.deliveryLogs.map((log) => (
                            <tr key={log.id}>
                              <td className="px-3 py-2 font-mono">
                                <span className="font-bold uppercase">{log.ownerRole}</span>
                                <br />
                                <span className="text-slate-500">
                                  {log.userId.slice(0, 8)}...
                                </span>
                              </td>
                              <td className="px-3 py-2 uppercase font-semibold">
                                {log.platform || "—"}
                              </td>
                              <td className="px-3 py-2">
                                <StatusBadge status={log.status} />
                              </td>
                              <td className="px-3 py-2 max-w-[200px] truncate text-slate-600">
                                {log.errorMessage || log.ticketId || "—"}
                              </td>
                              <td className="px-3 py-2 font-mono">{log.retryCount}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
