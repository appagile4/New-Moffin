import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { findCountryByIso } from "@/constants/countryCodes";
import { getCurrencyInfo } from "@/constants/currencies";
import type { CommissionFilterType, CommissionTimeframe } from "@/services/vendorPortalApi";
import { subscribeVendorRealtime } from "@/services/socketClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  selectPendingVendorCount,
  selectRecentDashboardTransactions,
  selectVendorWalletSummary,
} from "@/store/selectors/vendorSelectors";
import {
  refreshVendorProfileThunk,
  signOutVendorThunk,
  updateVendorProfilePhotoThunk,
} from "@/store/slices/vendorAuthSlice";
import {
  fetchCommissionTransactionsThunk,
  fetchDashboardBundleThunk,
  fetchLedgerTransactionsThunk,
  fetchOverviewStatsThunk,
  updateVendorProfileThunk,
} from "@/store/slices/vendorPortalSlice";
import {
  type OverviewPeriod,
  setOverviewPeriod,
  toApiTimeframe,
} from "@/store/slices/vendorWalletSlice";
import { pickProfilePhotoAsset } from "@/utils/imagePickerHelper";
import { confirmPlatformAction } from "@/utils/platformAlert";

export interface PeriodOption {
  key: OverviewPeriod;
  label: string;
}

export const DASHBOARD_PERIOD_OPTIONS: PeriodOption[] = [
  { key: "this_month", label: "This Month" },
  { key: "this_week", label: "This Week" },
  { key: "all_time", label: "All Time" },
];

const DASHBOARD_STALE_MS = 20_000;

/**
 * Optimized data, memoization, and refresh hook for the Dashboard tab.
 * Uses progressive/cached portal hydration and avoids full-bundle re-fetches on period switches.
 */
export function useVendorDashboardTab() {
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const currency = useAppSelector((state) => state.vendorWallet.currency);
  const period = useAppSelector((state) => state.vendorWallet.period);
  const wallet = useAppSelector((state) => state.vendorPortal.wallet);
  const lastLoadedAt = useAppSelector(
    (state) => state.vendorPortal.lastLoadedAt
  );
  const isLoadingDashboard = useAppSelector(
    (state) => state.vendorPortal.isLoadingDashboard
  );
  const portalError = useAppSelector((state) => state.vendorPortal.error);

  const summary = useAppSelector(selectVendorWalletSummary);
  const recentTransactions = useAppSelector(selectRecentDashboardTransactions);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showHubModal, setShowHubModal] = useState(false);

  const periodRef = useRef(period);
  useEffect(() => {
    periodRef.current = period;
  }, [period]);

  const lastLoadedRef = useRef(lastLoadedAt);
  useEffect(() => {
    lastLoadedRef.current = lastLoadedAt;
  }, [lastLoadedAt]);

  useEffect(() => {
    if (!token) return;
    const isStale =
      !lastLoadedRef.current ||
      Date.now() - lastLoadedRef.current > DASHBOARD_STALE_MS;
    if (isStale) {
      void dispatch(
        fetchDashboardBundleThunk({
          timeframe: toApiTimeframe(periodRef.current),
        })
      );
    }
  }, [dispatch, token]);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      if (
        lastLoadedRef.current &&
        Date.now() - lastLoadedRef.current > DASHBOARD_STALE_MS
      ) {
        void dispatch(
          fetchDashboardBundleThunk({
            timeframe: toApiTimeframe(periodRef.current),
            silent: true,
          })
        );
      }
    }, [dispatch, token])
  );

  const currentPeriodLabel = useMemo(
    () =>
      DASHBOARD_PERIOD_OPTIONS.find((item) => item.key === period)?.label ??
      "This Month",
    [period]
  );

  const handleCyclePeriod = useCallback(() => {
    const idx = DASHBOARD_PERIOD_OPTIONS.findIndex(
      (item) => item.key === period
    );
    const next =
      DASHBOARD_PERIOD_OPTIONS[(idx + 1) % DASHBOARD_PERIOD_OPTIONS.length];
    dispatch(setOverviewPeriod(next.key));
    if (token) {
      void dispatch(fetchOverviewStatsThunk(toApiTimeframe(next.key)));
    }
  }, [dispatch, period, token]);

  const handleRefresh = useCallback(async () => {
    if (!token) return;
    setIsRefreshing(true);
    try {
      await dispatch(
        fetchDashboardBundleThunk({
          timeframe: toApiTimeframe(period),
          force: true,
        })
      );
    } finally {
      setIsRefreshing(false);
    }
  }, [dispatch, period, token]);

  const openHubModal = useCallback(() => setShowHubModal(true), []);
  const closeHubModal = useCallback(() => setShowHubModal(false), []);

  return {
    currency,
    period,
    currentPeriodLabel,
    summary,
    recentTransactions,
    isInitialLoading: isLoadingDashboard && !wallet,
    isRefreshing,
    isSyncingEmpty: isLoadingDashboard,
    portalError,
    showHubModal,
    openHubModal,
    closeHubModal,
    handleCyclePeriod,
    handleRefresh,
  };
}

const COMMISSION_PAGE_SIZE = 10;

export const COMMISSION_MONTH_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: "All Months" },
  { value: 1, label: "Jan" },
  { value: 2, label: "Feb" },
  { value: 3, label: "Mar" },
  { value: 4, label: "Apr" },
  { value: 5, label: "May" },
  { value: 6, label: "Jun" },
  { value: 7, label: "Jul" },
  { value: 8, label: "Aug" },
  { value: 9, label: "Sep" },
  { value: 10, label: "Oct" },
  { value: 11, label: "Nov" },
  { value: 12, label: "Dec" },
];

/**
 * Optimized data, filtering, and pagination hook for the Commission tab.
 */
export function useVendorCommissionTab() {
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const currency = useAppSelector((state) => state.vendorWallet.currency);
  const pendingCount = useAppSelector(selectPendingVendorCount);
  const commissionTransactions = useAppSelector(
    (state) => state.vendorPortal.commissionTransactions
  );
  const commissionSummary = useAppSelector(
    (state) => state.vendorPortal.commissionSummary
  );
  const commissionPagination = useAppSelector(
    (state) => state.vendorPortal.commissionPagination
  );
  const isLoadingCommission = useAppSelector(
    (state) => state.vendorPortal.isLoadingCommission
  );
  const isLoadingMoreCommission = useAppSelector(
    (state) => state.vendorPortal.isLoadingMoreCommission
  );
  const commissionError = useAppSelector(
    (state) => state.vendorPortal.commissionError
  );

  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const yearOptions = useMemo(
    () => [currentYear, currentYear - 1, currentYear - 2, currentYear - 3],
    [currentYear]
  );

  const [typeFilter, setTypeFilter] = useState<CommissionFilterType>("all");
  const [timeframe, setTimeframe] = useState<CommissionTimeframe>("all");
  const [customMonth, setCustomMonth] = useState<number | null>(null);
  const [customYear, setCustomYear] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draftYear, setDraftYear] = useState<number>(currentYear);
  const [draftMonth, setDraftMonth] = useState<number | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const buildFilterQuery = useCallback(
    (page: number, append = false) => ({
      page,
      limit: COMMISSION_PAGE_SIZE,
      type: typeFilter,
      ...(customYear
        ? { year: customYear, month: customMonth }
        : { timeframe }),
      append,
    }),
    [typeFilter, customYear, customMonth, timeframe]
  );

  useEffect(() => {
    if (token) {
      void dispatch(
        fetchCommissionTransactionsThunk(buildFilterQuery(1, false))
      );
    }
  }, [dispatch, token, buildFilterQuery]);

  const loadedCountRef = useRef(commissionTransactions.length);
  useEffect(() => {
    loadedCountRef.current = commissionTransactions.length;
  }, [commissionTransactions.length]);

  useEffect(() => {
    if (!token) return;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeVendorRealtime(
      [
        "wallet:updated",
        "client_payment:updated",
        "withdrawal:updated",
        "tier:updated",
      ],
      () => {
        if (timerId) clearTimeout(timerId);
        timerId = setTimeout(() => {
          timerId = null;
          void dispatch(
            fetchCommissionTransactionsThunk({
              ...buildFilterQuery(1, false),
              limit: Math.max(COMMISSION_PAGE_SIZE, loadedCountRef.current),
              silent: true,
            })
          );
        }, 240);
      }
    );
    return () => {
      if (timerId) clearTimeout(timerId);
      unsubscribe();
    };
  }, [dispatch, token, buildFilterQuery]);

  const handleRefresh = useCallback(async () => {
    if (!token) return;
    setIsRefreshing(true);
    try {
      await Promise.all([
        dispatch(fetchDashboardBundleThunk({ force: true, silent: true })),
        dispatch(fetchCommissionTransactionsThunk(buildFilterQuery(1, false))),
      ]);
    } finally {
      setIsRefreshing(false);
    }
  }, [dispatch, token, buildFilterQuery]);

  const handleLoadMore = useCallback(() => {
    if (
      !token ||
      isLoadingCommission ||
      isLoadingMoreCommission ||
      !commissionPagination.hasMore
    ) {
      return;
    }
    const nextPage = (commissionPagination.page || 1) + 1;
    void dispatch(
      fetchCommissionTransactionsThunk(buildFilterQuery(nextPage, true))
    );
  }, [
    token,
    isLoadingCommission,
    isLoadingMoreCommission,
    commissionPagination.hasMore,
    commissionPagination.page,
    dispatch,
    buildFilterQuery,
  ]);

  const selectPeriodChip = useCallback((nextTimeframe: CommissionTimeframe) => {
    setCustomYear(null);
    setCustomMonth(null);
    setTimeframe(nextTimeframe);
  }, []);

  const openCustomPicker = useCallback(() => {
    setDraftYear(customYear ?? currentYear);
    setDraftMonth(customMonth);
    setPickerOpen(true);
  }, [customYear, customMonth, currentYear]);

  const applyCustomPicker = useCallback(() => {
    setCustomYear(draftYear);
    setCustomMonth(draftMonth);
    setPickerOpen(false);
  }, [draftYear, draftMonth]);

  const clearCustomPicker = useCallback(() => {
    setCustomYear(null);
    setCustomMonth(null);
    setTimeframe("all");
    setPickerOpen(false);
  }, []);

  const closeCustomPicker = useCallback(() => {
    setPickerOpen(false);
  }, []);

  const customChipLabel = useMemo(() => {
    if (!customYear) return "Month / Year";
    if (customMonth) {
      const mLabel =
        COMMISSION_MONTH_OPTIONS.find((m) => m.value === customMonth)?.label ??
        customMonth;
      return `${mLabel} ${customYear}`;
    }
    return `Year ${customYear}`;
  }, [customYear, customMonth]);

  return {
    currency,
    pendingCount,
    commissionTransactions,
    commissionSummary,
    commissionPagination,
    isLoadingCommission,
    isLoadingMoreCommission,
    isRefreshing,
    commissionError,
    typeFilter,
    setTypeFilter,
    timeframe,
    customYear,
    customMonth,
    customChipLabel,
    yearOptions,
    pickerOpen,
    draftYear,
    setDraftYear,
    draftMonth,
    setDraftMonth,
    selectPeriodChip,
    openCustomPicker,
    applyCustomPicker,
    clearCustomPicker,
    closeCustomPicker,
    handleRefresh,
    handleLoadMore,
  };
}

/**
 * Optimized data, lazy ledger fetching, and summary hook for the Statement tab.
 */
export function useVendorStatementTab() {
  const dispatch = useAppDispatch();
  const token = useAppSelector((state) => state.vendorAuth.token);
  const currency = useAppSelector((state) => state.vendorWallet.currency);
  const wallet = useAppSelector((state) => state.vendorPortal.wallet);
  const ledgerTransactions = useAppSelector(
    (state) => state.vendorPortal.ledgerTransactions
  );
  const ledgerPagination = useAppSelector(
    (state) => state.vendorPortal.ledgerPagination
  );
  const isLoadingDashboard = useAppSelector(
    (state) => state.vendorPortal.isLoadingDashboard
  );
  const isLoadingLedger = useAppSelector(
    (state) => state.vendorPortal.isLoadingLedger
  );
  const isLoadingMoreLedger = useAppSelector(
    (state) => state.vendorPortal.isLoadingMoreLedger
  );

  const summary = useAppSelector(selectVendorWalletSummary);

  const [viewMode, setViewMode] = useState<"operations" | "ledger">(
    "operations"
  );
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    if (
      token &&
      viewMode === "ledger" &&
      ledgerTransactions.length === 0 &&
      !isLoadingLedger
    ) {
      void dispatch(fetchLedgerTransactionsThunk({ page: 1, limit: 20 }));
    }
  }, [dispatch, token, viewMode, ledgerTransactions.length, isLoadingLedger]);

  const handleRefresh = useCallback(async () => {
    if (!token) return;
    setIsRefreshing(true);
    try {
      await dispatch(fetchDashboardBundleThunk({ force: true }));
    } finally {
      setIsRefreshing(false);
    }
  }, [dispatch, token]);

  const handleLoadMoreLedger = useCallback(() => {
    if (!token || isLoadingMoreLedger) return;
    if (ledgerPagination.page >= ledgerPagination.totalPages) return;
    void dispatch(
      fetchLedgerTransactionsThunk({
        page: ledgerPagination.page + 1,
        limit: ledgerPagination.limit || 20,
        append: true,
      })
    );
  }, [
    dispatch,
    token,
    isLoadingMoreLedger,
    ledgerPagination.page,
    ledgerPagination.totalPages,
    ledgerPagination.limit,
  ]);

  return {
    wallet,
    currency,
    summary,
    viewMode,
    setViewMode,
    ledgerTransactions,
    ledgerPagination,
    isLoadingDashboard,
    isLoadingLedger,
    isLoadingMoreLedger,
    isRefreshing,
    handleRefresh,
    handleLoadMoreLedger,
  };
}

/**
 * Optimized profile & preferences hook using narrow Redux selectors and memoized callbacks.
 */
export function useVendorProfileTab() {
  const dispatch = useAppDispatch();
  const vendor = useAppSelector((state) => state.vendorAuth.vendor);
  const token = useAppSelector((state) => state.vendorAuth.token);
  const refreshing = useAppSelector((state) => state.vendorAuth.isRefreshing);
  const isUploadingPhoto = useAppSelector(
    (state) => state.vendorAuth.isUploadingPhoto
  );
  const statusError = useAppSelector((state) => state.vendorAuth.error);

  const fcfsStatus = useAppSelector((state) => state.vendorPortal.fcfsStatus);
  const tierProgress = useAppSelector(
    (state) => state.vendorPortal.tierProgress
  );
  const isSaving = useAppSelector((state) => state.vendorPortal.isSaving);
  const isLoadingDashboard = useAppSelector(
    (state) => state.vendorPortal.isLoadingDashboard
  );

  const currency = useAppSelector((state) => state.vendorWallet.currency);
  const notificationsEnabled = useAppSelector(
    (state) => state.notifications.notificationsEnabled
  );
  const currencyInfo = useMemo(() => getCurrencyInfo(currency), [currency]);

  const [editOpen, setEditOpen] = useState(false);
  const [firstNameInput, setFirstNameInput] = useState("");
  const [lastNameInput, setLastNameInput] = useState("");
  const [mobileInput, setMobileInput] = useState("");
  const [whatsappInput, setWhatsappInput] = useState("");
  const [telegramInput, setTelegramInput] = useState("");
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (token && !fcfsStatus) {
      void dispatch(fetchDashboardBundleThunk());
    }
  }, [dispatch, token, fcfsStatus]);

  const handleRefresh = useCallback(() => {
    void dispatch(refreshVendorProfileThunk());
    if (token) void dispatch(fetchDashboardBundleThunk({ force: true }));
  }, [dispatch, token]);

  const handlePickAndUploadPhoto = useCallback(async () => {
    if (isUploadingPhoto) return;
    const asset = await pickProfilePhotoAsset();
    if (asset) {
      await dispatch(updateVendorProfilePhotoThunk(asset));
    }
  }, [dispatch, isUploadingPhoto]);

  const openEditModal = useCallback(() => {
    if (!vendor) return;
    setFirstNameInput(vendor.firstName || "");
    setLastNameInput(vendor.lastName || "");
    setMobileInput(vendor.localMobileNumber || vendor.mobileNumber || "");
    setWhatsappInput(
      vendor.localWhatsappNumber || vendor.whatsappNumber || ""
    );
    setTelegramInput(vendor.telegramId || "");
    setFocusedField(null);
    setEditError(null);
    setEditOpen(true);
  }, [vendor]);

  const closeEditModal = useCallback(() => setEditOpen(false), []);

  const handleSaveProfile = useCallback(async () => {
    if (!firstNameInput.trim() || !lastNameInput.trim()) {
      setEditError("First and last name cannot be empty.");
      return;
    }
    setEditError(null);
    try {
      await dispatch(
        updateVendorProfileThunk({
          payload: {
            firstName: firstNameInput.trim(),
            lastName: lastNameInput.trim(),
            mobileNumber: mobileInput.trim() || undefined,
            whatsappNumber: whatsappInput.trim(),
            telegramId: telegramInput.trim(),
          },
        })
      ).unwrap();
      await dispatch(refreshVendorProfileThunk());
      setEditOpen(false);
    } catch (err) {
      setEditError(
        typeof err === "string" ? err : "Could not update profile."
      );
    }
  }, [
    dispatch,
    firstNameInput,
    lastNameInput,
    mobileInput,
    whatsappInput,
    telegramInput,
  ]);

  const handleSignOut = useCallback(() => {
    confirmPlatformAction({
      title: "Sign Out",
      message: "Sign out of your Mofinn vendor account on this device?",
      confirmLabel: "Sign Out",
      destructive: true,
      onConfirm: async () => {
        await dispatch(signOutVendorThunk());
        router.replace("/(auth)/login_Register/vendorlogin");
      },
    });
  }, [dispatch]);

  const vendorId = vendor?.id;
  const vendorCountryIso = vendor?.countryIso;
  const vendorFirstName = vendor?.firstName;
  const vendorLastName = vendor?.lastName;
  const vendorVerificationStatus = vendor?.verificationStatus;

  const country = useMemo(
    () => findCountryByIso(vendorCountryIso),
    [vendorCountryIso]
  );

  const initials = useMemo(
    () =>
      `${vendorFirstName?.[0] || ""}${vendorLastName?.[0] || ""}`.toUpperCase() ||
      "V",
    [vendorFirstName, vendorLastName]
  );

  const memberCode = useMemo(
    () =>
      vendorId
        ? `#${vendorId.replace(/-/g, "").slice(0, 6).toUpperCase()}`
        : "#—",
    [vendorId]
  );

  const verificationMeta = useMemo(() => {
    if (vendorVerificationStatus === "approved") {
      return {
        label: "Verified Partner",
        shortLabel: "Verified",
        dot: "#34D399",
        pillBg: "#ECFDF5",
        pillText: "#047857",
      };
    }
    if (vendorVerificationStatus === "rejected") {
      return {
        label: "Action Required",
        shortLabel: "Rejected",
        dot: "#F87171",
        pillBg: "#FEF2F2",
        pillText: "#B91C1C",
      };
    }
    return {
      label: "Verification Pending",
      shortLabel: "Pending",
      dot: "#FBBF24",
      pillBg: "#FFFBEB",
      pillText: "#B45309",
    };
  }, [vendorVerificationStatus]);

  return {
    vendor,
    token,
    refreshing,
    isUploadingPhoto,
    statusError,
    fcfsStatus,
    tierProgress,
    isSaving,
    isLoadingDashboard,
    currency,
    currencyInfo,
    notificationsEnabled,
    country,
    initials,
    memberCode,
    verificationMeta,
    editOpen,
    firstNameInput,
    setFirstNameInput,
    lastNameInput,
    setLastNameInput,
    mobileInput,
    setMobileInput,
    whatsappInput,
    setWhatsappInput,
    telegramInput,
    setTelegramInput,
    focusedField,
    setFocusedField,
    editError,
    handleRefresh,
    handlePickAndUploadPhoto,
    openEditModal,
    closeEditModal,
    handleSaveProfile,
    handleSignOut,
  };
}
