import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { ProfilePhotoAsset } from "@/services/vendorAuthApi";
import {
  addBankAccountApi,
  addWalletApi,
  approveIncomingPaymentApi,
  approveWithdrawalApi,
  createTopUpApi,
  createWithdrawalApi,
  deleteBankAccountApi,
  deleteVendorDocumentApi,
  deleteWalletApi,
  getBankAccountsApi,
  getFcfsStatusApi,
  getIncomingPaymentRequestsApi,
  getMonthlyHistoryApi,
  getPaymentDestinationsApi,
  getTierMovementsApi,
  getTierProgressApi,
  getTiersApi,
  getTopUpsApi,
  getVendorCommissionTransactionsApi,
  getVendorDocumentsApi,
  getVendorFullProfileApi,
  getVendorOverviewStatsApi,
  getVendorWalletApi,
  getVendorWalletTransactionsApi,
  getWalletsApi,
  getWithdrawalsApi,
  rejectIncomingPaymentApi,
  rejectWithdrawalApi,
  setDefaultBankAccountApi,
  setDefaultWalletApi,
  submitPaymentConfirmationApi,
  updateBankAccountApi,
  updateVendorProfileApi,
  updateWalletApi,
  uploadVendorDocumentApi,
  type ClientPaymentRequestItem,
  type CommissionTransactionItem,
  type CommissionTransactionQuery,
  type CommissionTransactionsSummary,
  type CompanyPaymentDestination,
  type ExtendedVendorProfile,
  type FcfsQueueStatus,
  type PaginationMeta,
  type TierMovementItem,
  type TopUpRequestItem,
  type VendorBankAccount,
  type VendorDocumentItem,
  type VendorMonthlyHistoryItem,
  type VendorOverviewStats,
  type VendorPaymentWallet,
  type VendorTierItem,
  type VendorTierProgress,
  type VendorWalletSummary,
  type VendorWithdrawalEligibilityReport,
  type VendorWithdrawalItem,
  type WalletLedgerTransaction,
} from "@/services/vendorPortalApi";
import {
  signOutVendorThunk,
  syncVendorProfileLocally,
} from "@/store/slices/vendorAuthSlice";

export interface VendorPortalState {
  profile: ExtendedVendorProfile | null;
  wallet: VendorWalletSummary | null;
  overviewStats: VendorOverviewStats | null;
  ledgerTransactions: WalletLedgerTransaction[];
  ledgerPagination: PaginationMeta;
  isLoadingLedger: boolean;
  isLoadingMoreLedger: boolean;
  commissionTransactions: CommissionTransactionItem[];
  commissionSummary: CommissionTransactionsSummary | null;
  commissionPagination: PaginationMeta;
  isLoadingCommission: boolean;
  isLoadingMoreCommission: boolean;
  commissionError: string | null;
  bankAccounts: VendorBankAccount[];
  isLoadingBankAccounts: boolean;
  wallets: VendorPaymentWallet[];
  isLoadingWallets: boolean;
  documents: VendorDocumentItem[];
  isLoadingDocuments: boolean;
  destinations: CompanyPaymentDestination[];
  destinationsPagination: PaginationMeta;
  isLoadingDestinations: boolean;
  isLoadingMoreDestinations: boolean;
  topUps: TopUpRequestItem[];
  topUpsPagination: PaginationMeta;
  isLoadingTopUps: boolean;
  isLoadingMoreTopUps: boolean;
  incomingPayments: ClientPaymentRequestItem[];
  incomingPagination: PaginationMeta;
  isLoadingIncoming: boolean;
  isLoadingMoreIncoming: boolean;
  withdrawals: VendorWithdrawalItem[];
  withdrawalEligibility: VendorWithdrawalEligibilityReport | null;
  withdrawalsPagination: PaginationMeta;
  isLoadingWithdrawals: boolean;
  isLoadingMoreWithdrawals: boolean;
  tiers: VendorTierItem[];
  isLoadingTiers: boolean;
  tierProgress: VendorTierProgress | null;
  monthlyHistory: VendorMonthlyHistoryItem[];
  tierMovements: TierMovementItem[];
  fcfsStatus: FcfsQueueStatus | null;
  isLoadingDashboard: boolean;
  isSaving: boolean;
  actionPendingId: string | null;
  lastLoadedAt: number | null;
  error: string | null;
}

const DEFAULT_PAGINATION = (limit = 20): PaginationMeta => ({
  total: 0,
  page: 1,
  limit,
  totalPages: 1,
  hasMore: false,
});

const initialState: VendorPortalState = {
  profile: null,
  wallet: null,
  overviewStats: null,
  ledgerTransactions: [],
  ledgerPagination: DEFAULT_PAGINATION(20),
  isLoadingLedger: false,
  isLoadingMoreLedger: false,
  commissionTransactions: [],
  commissionSummary: null,
  commissionPagination: {
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 1,
    hasMore: false,
  },
  isLoadingCommission: false,
  isLoadingMoreCommission: false,
  commissionError: null,
  bankAccounts: [],
  isLoadingBankAccounts: false,
  wallets: [],
  isLoadingWallets: false,
  documents: [],
  isLoadingDocuments: false,
  destinations: [],
  destinationsPagination: DEFAULT_PAGINATION(15),
  isLoadingDestinations: false,
  isLoadingMoreDestinations: false,
  topUps: [],
  topUpsPagination: DEFAULT_PAGINATION(20),
  isLoadingTopUps: false,
  isLoadingMoreTopUps: false,
  incomingPayments: [],
  incomingPagination: DEFAULT_PAGINATION(20),
  isLoadingIncoming: false,
  isLoadingMoreIncoming: false,
  withdrawals: [],
  withdrawalEligibility: null,
  withdrawalsPagination: DEFAULT_PAGINATION(20),
  isLoadingWithdrawals: false,
  isLoadingMoreWithdrawals: false,
  tiers: [],
  isLoadingTiers: false,
  tierProgress: null,
  monthlyHistory: [],
  tierMovements: [],
  fcfsStatus: null,
  isLoadingDashboard: false,
  isSaving: false,
  actionPendingId: null,
  lastLoadedAt: null,
  error: null,
};

const PORTAL_CACHE_PREFIX = "@moffin_vendor_portal_cache";

const getPortalCacheKey = (vendorId?: string | null): string =>
  vendorId ? `${PORTAL_CACHE_PREFIX}:${vendorId}` : PORTAL_CACHE_PREFIX;

interface CachedPortalSnapshot {
  wallet: VendorWalletSummary | null;
  overviewStats: VendorOverviewStats | null;
  topUps: TopUpRequestItem[];
  topUpsPagination: PaginationMeta;
  incomingPayments: ClientPaymentRequestItem[];
  incomingPagination: PaginationMeta;
  withdrawals: VendorWithdrawalItem[];
  withdrawalEligibility: VendorWithdrawalEligibilityReport | null;
  withdrawalsPagination: PaginationMeta;
  tierProgress: VendorTierProgress | null;
  fcfsStatus: FcfsQueueStatus | null;
  savedAt: number;
}

const savePortalSnapshotCache = async (
  vendorId: string | null | undefined,
  snapshot: CachedPortalSnapshot
): Promise<void> => {
  if (!vendorId) return;
  try {
    await AsyncStorage.setItem(
      getPortalCacheKey(vendorId),
      JSON.stringify(snapshot)
    );
  } catch {
    // Non-fatal cache write failure
  }
};

export const hydratePortalCacheThunk = createAsyncThunk<
  CachedPortalSnapshot | null,
  string | null
>("vendorPortal/hydrateCache", async (vendorId) => {
  if (!vendorId) return null;
  try {
    const raw = await AsyncStorage.getItem(getPortalCacheKey(vendorId));
    if (!raw) return null;
    return JSON.parse(raw) as CachedPortalSnapshot;
  } catch {
    return null;
  }
});

let dashboardBundleInFlight = false;

interface DashboardCorePayload {
  wallet: VendorWalletSummary;
  overviewStats: VendorOverviewStats;
  topUps: TopUpRequestItem[];
  topUpsPagination: PaginationMeta;
  incomingPayments: ClientPaymentRequestItem[];
  incomingPagination: PaginationMeta;
  withdrawals: VendorWithdrawalItem[];
  withdrawalEligibility: VendorWithdrawalEligibilityReport | null;
  withdrawalsPagination: PaginationMeta;
}

const extractToken = (getState: () => unknown): string => {
  const token = (getState() as { vendorAuth?: { token?: string | null } })
    ?.vendorAuth?.token;
  if (!token) {
    throw new Error("Please sign in to access vendor features.");
  }
  return token;
};

const extractVendorId = (getState: () => unknown): string | null =>
  (getState() as { vendorAuth?: { vendor?: { id?: string } | null } })
    ?.vendorAuth?.vendor?.id ?? null;

const toErrorMessage = (err: unknown, fallback: string): string =>
  err instanceof Error ? err.message : fallback;

export const fetchDashboardBundleThunk = createAsyncThunk<
  {
    profile: ExtendedVendorProfile;
    wallet: VendorWalletSummary;
    overviewStats: VendorOverviewStats;
    ledgerTransactions: WalletLedgerTransaction[];
    ledgerPagination: PaginationMeta;
    topUps: TopUpRequestItem[];
    topUpsPagination: PaginationMeta;
    incomingPayments: ClientPaymentRequestItem[];
    incomingPagination: PaginationMeta;
    withdrawals: VendorWithdrawalItem[];
    withdrawalEligibility: VendorWithdrawalEligibilityReport | null;
    withdrawalsPagination: PaginationMeta;
    tierProgress: VendorTierProgress;
    fcfsStatus: FcfsQueueStatus;
  },
  {
    timeframe?: "today" | "week" | "month" | "year" | "all";
    silent?: boolean;
    force?: boolean;
  } | void,
  { rejectValue: string }
>(
  "vendorPortal/fetchDashboardBundle",
  async (args, { getState, dispatch, rejectWithValue }) => {
    dashboardBundleInFlight = true;
    try {
      const token = extractToken(getState);
      const vendorId = extractVendorId(getState);
      const timeframe = args?.timeframe ?? "month";

      // Start all network requests in parallel, but resolve core first-paint data immediately
      const walletPromise = getVendorWalletApi(token);
      const overviewPromise = getVendorOverviewStatsApi(token, timeframe);
      const topUpsPromise = getTopUpsApi(token, { page: 1, limit: 15 });
      const incomingPromise = getIncomingPaymentRequestsApi(token, {
        page: 1,
        limit: 15,
      });
      const withdrawalsPromise = getWithdrawalsApi(token, { page: 1, limit: 15 });

      const profilePromise = getVendorFullProfileApi(token);
      const ledgerPromise = getVendorWalletTransactionsApi(token, {
        page: 1,
        limit: 20,
      });
      const tierPromise = getTierProgressApi(token);
      const fcfsPromise = getFcfsStatusApi(token);

      const [wallet, overviewStats, topUpsRes, incomingRes, withdrawalsRes] =
        await Promise.all([
          walletPromise,
          overviewPromise,
          topUpsPromise,
          incomingPromise,
          withdrawalsPromise,
        ]);

      dispatch(
        applyDashboardCoreSnapshot({
          wallet,
          overviewStats,
          topUps: topUpsRes.topUps,
          topUpsPagination: topUpsRes.pagination,
          incomingPayments: incomingRes.transactions,
          incomingPagination: incomingRes.pagination,
          withdrawals: withdrawalsRes.withdrawals,
          withdrawalEligibility: withdrawalsRes.eligibility ?? null,
          withdrawalsPagination: withdrawalsRes.pagination,
        })
      );

      const [profile, ledgerRes, tierProgress, fcfsStatus] = await Promise.all([
        profilePromise,
        ledgerPromise,
        tierPromise,
        fcfsPromise,
      ]);

      dispatch(syncVendorProfileLocally(profile));

      const finalEligibility =
        withdrawalsRes.eligibility ?? tierProgress.withdrawalEligibility ?? null;

      void savePortalSnapshotCache(vendorId, {
        wallet,
        overviewStats,
        topUps: topUpsRes.topUps,
        topUpsPagination: topUpsRes.pagination,
        incomingPayments: incomingRes.transactions,
        incomingPagination: incomingRes.pagination,
        withdrawals: withdrawalsRes.withdrawals,
        withdrawalEligibility: finalEligibility,
        withdrawalsPagination: withdrawalsRes.pagination,
        tierProgress,
        fcfsStatus,
        savedAt: Date.now(),
      });

      return {
        profile,
        wallet,
        overviewStats,
        ledgerTransactions: ledgerRes.transactions,
        ledgerPagination: ledgerRes.pagination,
        topUps: topUpsRes.topUps,
        topUpsPagination: topUpsRes.pagination,
        incomingPayments: incomingRes.transactions,
        incomingPagination: incomingRes.pagination,
        withdrawals: withdrawalsRes.withdrawals,
        withdrawalEligibility: finalEligibility,
        withdrawalsPagination: withdrawalsRes.pagination,
        tierProgress,
        fcfsStatus,
      };
    } catch (err) {
      return rejectWithValue(
        toErrorMessage(err, "Failed to load vendor dashboard data.")
      );
    } finally {
      dashboardBundleInFlight = false;
    }
  },
  {
    condition: (args) => {
      if (args?.force || args?.silent) return true;
      return !dashboardBundleInFlight;
    },
  }
);

export const fetchLedgerTransactionsThunk = createAsyncThunk<
  {
    transactions: WalletLedgerTransaction[];
    pagination: PaginationMeta;
    append: boolean;
  },
  {
    page?: number;
    limit?: number;
    transactionType?: string;
    append?: boolean;
    silent?: boolean;
  } | void,
  { rejectValue: string }
>("vendorPortal/fetchLedgerTransactions", async (args, { getState, rejectWithValue }) => {
  try {
    const token = extractToken(getState);
    const res = await getVendorWalletTransactionsApi(token, {
      page: args?.page ?? 1,
      limit: args?.limit ?? 20,
      transactionType: args?.transactionType,
    });
    return {
      transactions: res.transactions,
      pagination: res.pagination,
      append: Boolean(args?.append),
    };
  } catch (err) {
    return rejectWithValue(
      toErrorMessage(err, "Failed to load wallet ledger entries.")
    );
  }
});

export const fetchIncomingPaymentsThunk = createAsyncThunk<
  {
    transactions: ClientPaymentRequestItem[];
    pagination: PaginationMeta;
    append: boolean;
  },
  {
    page?: number;
    limit?: number;
    status?: string;
    append?: boolean;
    silent?: boolean;
  } | void,
  { rejectValue: string }
>("vendorPortal/fetchIncomingPayments", async (args, { getState, rejectWithValue }) => {
  try {
    const token = extractToken(getState);
    const res = await getIncomingPaymentRequestsApi(token, {
      page: args?.page ?? 1,
      limit: args?.limit ?? 20,
      status: args?.status,
    });
    return {
      transactions: res.transactions,
      pagination: res.pagination,
      append: Boolean(args?.append),
    };
  } catch (err) {
    return rejectWithValue(
      toErrorMessage(err, "Failed to load incoming client payments.")
    );
  }
});

export const fetchOverviewStatsThunk = createAsyncThunk<
  VendorOverviewStats,
  "today" | "week" | "month" | "year" | "all",
  { rejectValue: string }
>("vendorPortal/fetchOverviewStats", async (timeframe, { getState, rejectWithValue }) => {
  try {
    const token = extractToken(getState);
    return await getVendorOverviewStatsApi(token, timeframe);
  } catch (err) {
    return rejectWithValue(
      toErrorMessage(err, "Failed to load overview statistics.")
    );
  }
});

export interface FetchCommissionParams extends CommissionTransactionQuery {
  append?: boolean;
  silent?: boolean;
}

export const fetchCommissionTransactionsThunk = createAsyncThunk<
  {
    transactions: CommissionTransactionItem[];
    summary: CommissionTransactionsSummary;
    pagination: PaginationMeta;
    append: boolean;
  },
  FetchCommissionParams | void,
  { rejectValue: string }
>(
  "vendorPortal/fetchCommissionTransactions",
  async (params, { getState, rejectWithValue }) => {
    try {
      const token = extractToken(getState);
      const { append = false, page, limit, type, timeframe, month, year } =
        params ?? {};
      const data = await getVendorCommissionTransactionsApi(token, {
        limit: limit ?? 10,
        page,
        type,
        timeframe,
        month,
        year,
      });
      return { ...data, append };
    } catch (err) {
      return rejectWithValue(
        toErrorMessage(err, "Failed to load commission transactions.")
      );
    }
  }
);

export const updateVendorProfileThunk = createAsyncThunk<
  ExtendedVendorProfile,
  {
    payload: {
      firstName?: string;
      lastName?: string;
      mobileNumber?: string;
      countryIso?: string;
      countryCode?: string;
      whatsappNumber?: string;
      whatsappCountryIso?: string;
      whatsappCountryCode?: string;
      telegramId?: string;
    };
    photo?: ProfilePhotoAsset | null;
  },
  { rejectValue: string }
>(
  "vendorPortal/updateProfile",
  async ({ payload, photo }, { getState, dispatch, rejectWithValue }) => {
    try {
      const token = extractToken(getState);
      const updated = await updateVendorProfileApi(token, payload, photo);
      dispatch(syncVendorProfileLocally(updated));
      return updated;
    } catch (err) {
      return rejectWithValue(
        toErrorMessage(err, "Failed to update vendor profile.")
      );
    }
  }
);

// =============================================================================
// BANK ACCOUNTS THUNKS
// =============================================================================

export const fetchBankAccountsThunk = createAsyncThunk<
  VendorBankAccount[],
  void,
  { rejectValue: string }
>("vendorPortal/fetchBankAccounts", async (_, { getState, rejectWithValue }) => {
  try {
    return await getBankAccountsApi(extractToken(getState));
  } catch (err) {
    return rejectWithValue(toErrorMessage(err, "Failed to load bank accounts."));
  }
});

export const addBankAccountThunk = createAsyncThunk<
  VendorBankAccount[],
  {
    accountNumber: string;
    ifscCode: string;
    bankName: string;
    accountHolderName: string;
    branchName: string;
    isDefault?: boolean;
  },
  { rejectValue: string }
>("vendorPortal/addBankAccount", async (payload, { getState, rejectWithValue }) => {
  try {
    const res = await addBankAccountApi(extractToken(getState), payload);
    return res.bankAccounts;
  } catch (err) {
    return rejectWithValue(toErrorMessage(err, "Failed to add bank account."));
  }
});

export const updateBankAccountThunk = createAsyncThunk<
  VendorBankAccount[],
  {
    bankAccountId: string;
    payload: Partial<{
      accountNumber: string;
      ifscCode: string;
      bankName: string;
      accountHolderName: string;
      branchName: string;
      isDefault: boolean;
    }>;
  },
  { rejectValue: string }
>(
  "vendorPortal/updateBankAccount",
  async ({ bankAccountId, payload }, { getState, rejectWithValue }) => {
    try {
      const res = await updateBankAccountApi(
        extractToken(getState),
        bankAccountId,
        payload
      );
      return res.bankAccounts;
    } catch (err) {
      return rejectWithValue(
        toErrorMessage(err, "Failed to update bank account.")
      );
    }
  }
);

export const setDefaultBankAccountThunk = createAsyncThunk<
  VendorBankAccount[],
  string,
  { rejectValue: string }
>(
  "vendorPortal/setDefaultBankAccount",
  async (bankAccountId, { getState, rejectWithValue }) => {
    try {
      const res = await setDefaultBankAccountApi(
        extractToken(getState),
        bankAccountId
      );
      return res.bankAccounts;
    } catch (err) {
      return rejectWithValue(
        toErrorMessage(err, "Failed to set default bank account.")
      );
    }
  }
);

export const deleteBankAccountThunk = createAsyncThunk<
  VendorBankAccount[],
  string,
  { rejectValue: string }
>(
  "vendorPortal/deleteBankAccount",
  async (bankAccountId, { getState, rejectWithValue }) => {
    try {
      const res = await deleteBankAccountApi(
        extractToken(getState),
        bankAccountId
      );
      return res.bankAccounts;
    } catch (err) {
      return rejectWithValue(
        toErrorMessage(err, "Failed to delete bank account.")
      );
    }
  }
);

// =============================================================================
// WALLETS / UPI THUNKS
// =============================================================================

export const fetchWalletsThunk = createAsyncThunk<
  VendorPaymentWallet[],
  void,
  { rejectValue: string }
>("vendorPortal/fetchWallets", async (_, { getState, rejectWithValue }) => {
  try {
    return await getWalletsApi(extractToken(getState));
  } catch (err) {
    return rejectWithValue(toErrorMessage(err, "Failed to load wallets."));
  }
});

export const addWalletThunk = createAsyncThunk<
  VendorPaymentWallet[],
  {
    payload: { walletName: string; walletId: string; isDefault?: boolean };
    qrAsset?: ProfilePhotoAsset | null;
  },
  { rejectValue: string }
>("vendorPortal/addWallet", async ({ payload, qrAsset }, { getState, rejectWithValue }) => {
  try {
    const res = await addWalletApi(extractToken(getState), payload, qrAsset);
    return res.wallets;
  } catch (err) {
    return rejectWithValue(toErrorMessage(err, "Failed to add wallet."));
  }
});

export const updateWalletThunk = createAsyncThunk<
  VendorPaymentWallet[],
  {
    walletSubId: string;
    payload: Partial<{ walletName: string; walletId: string; isDefault: boolean }>;
    qrAsset?: ProfilePhotoAsset | null;
  },
  { rejectValue: string }
>(
  "vendorPortal/updateWallet",
  async ({ walletSubId, payload, qrAsset }, { getState, rejectWithValue }) => {
    try {
      const res = await updateWalletApi(
        extractToken(getState),
        walletSubId,
        payload,
        qrAsset
      );
      return res.wallets;
    } catch (err) {
      return rejectWithValue(toErrorMessage(err, "Failed to update wallet."));
    }
  }
);

export const setDefaultWalletThunk = createAsyncThunk<
  VendorPaymentWallet[],
  string,
  { rejectValue: string }
>("vendorPortal/setDefaultWallet", async (walletSubId, { getState, rejectWithValue }) => {
  try {
    const res = await setDefaultWalletApi(extractToken(getState), walletSubId);
    return res.wallets;
  } catch (err) {
    return rejectWithValue(toErrorMessage(err, "Failed to set default wallet."));
  }
});

export const deleteWalletThunk = createAsyncThunk<
  VendorPaymentWallet[],
  string,
  { rejectValue: string }
>("vendorPortal/deleteWallet", async (walletSubId, { getState, rejectWithValue }) => {
  try {
    const res = await deleteWalletApi(extractToken(getState), walletSubId);
    return res.wallets;
  } catch (err) {
    return rejectWithValue(toErrorMessage(err, "Failed to delete wallet."));
  }
});

// =============================================================================
// DOCUMENTS THUNKS
// =============================================================================

export const fetchDocumentsThunk = createAsyncThunk<
  VendorDocumentItem[],
  void,
  { rejectValue: string }
>("vendorPortal/fetchDocuments", async (_, { getState, rejectWithValue }) => {
  try {
    return await getVendorDocumentsApi(extractToken(getState));
  } catch (err) {
    return rejectWithValue(toErrorMessage(err, "Failed to load documents."));
  }
});

export const uploadDocumentThunk = createAsyncThunk<
  VendorDocumentItem,
  {
    payload: { documentType: string; title: string; notes?: string };
    asset: ProfilePhotoAsset;
  },
  { rejectValue: string }
>(
  "vendorPortal/uploadDocument",
  async ({ payload, asset }, { getState, rejectWithValue }) => {
    try {
      return await uploadVendorDocumentApi(
        extractToken(getState),
        payload,
        asset
      );
    } catch (err) {
      return rejectWithValue(
        toErrorMessage(err, "Failed to upload vendor document.")
      );
    }
  }
);

export const deleteDocumentThunk = createAsyncThunk<
  string,
  string,
  { rejectValue: string }
>("vendorPortal/deleteDocument", async (documentId, { getState, rejectWithValue }) => {
  try {
    const res = await deleteVendorDocumentApi(extractToken(getState), documentId);
    return res.deletedId;
  } catch (err) {
    return rejectWithValue(toErrorMessage(err, "Failed to delete document."));
  }
});

// =============================================================================
// DESTINATIONS, TOP-UPS & PROOFS THUNKS
// =============================================================================

const normalizeDestinationsPagination = (
  pagination: PaginationMeta | undefined,
  count: number,
  page: number,
  limit: number
): PaginationMeta => {
  if (!pagination) {
    return {
      total: count,
      page: 1,
      limit: Math.max(limit, count),
      totalPages: 1,
      hasMore: false,
    };
  }
  const resolvedPage = pagination.page ?? page;
  const resolvedTotalPages = Math.max(1, pagination.totalPages ?? 1);
  return {
    total: pagination.total ?? count,
    page: resolvedPage,
    limit: pagination.limit ?? limit,
    totalPages: resolvedTotalPages,
    hasMore: pagination.hasMore ?? resolvedPage < resolvedTotalPages,
  };
};

export const fetchPaymentDestinationsThunk = createAsyncThunk<
  {
    destinations: CompanyPaymentDestination[];
    pagination: PaginationMeta;
    append: boolean;
  },
  {
    includeAllCountries?: boolean;
    type?: "bank" | "wallet";
    search?: string;
    page?: number;
    limit?: number;
    append?: boolean;
  } | void,
  { rejectValue: string }
>(
  "vendorPortal/fetchPaymentDestinations",
  async (args, { getState, rejectWithValue }) => {
    try {
      const token = extractToken(getState);
      const append = Boolean(args?.append);
      const page = args?.page ?? 1;
      const limit = args?.limit ?? (args?.includeAllCountries ? 15 : 50);
      const res = await getPaymentDestinationsApi(token, {
        includeAllCountries: args?.includeAllCountries,
        type: args?.type,
        search: args?.search,
        page,
        limit,
      });
      return {
        destinations: res.destinations,
        pagination: normalizeDestinationsPagination(
          res.pagination,
          res.destinations.length,
          page,
          limit
        ),
        append,
      };
    } catch (err) {
      return rejectWithValue(
        toErrorMessage(err, "Failed to load payment destinations.")
      );
    }
  }
);

export const fetchTopUpsBundleThunk = createAsyncThunk<
  {
    destinations: CompanyPaymentDestination[];
    destinationsPagination?: PaginationMeta;
    topUps: TopUpRequestItem[];
    pagination: PaginationMeta;
    bankAccounts: VendorBankAccount[];
    wallets: VendorPaymentWallet[];
    append: boolean;
  },
  {
    includeAllCountries?: boolean;
    status?: string;
    page?: number;
    limit?: number;
    append?: boolean;
    silent?: boolean;
    destinationType?: "bank" | "wallet";
    destinationSearch?: string;
  } | void,
  { rejectValue: string }
>("vendorPortal/fetchTopUpsBundle", async (args, { getState, rejectWithValue }) => {
  try {
    const token = extractToken(getState);
    const append = Boolean(args?.append);
    const page = args?.page ?? 1;
    const limit = args?.limit ?? 20;

    if (append) {
      const topUpsRes = await getTopUpsApi(token, {
        page,
        limit,
        status: args?.status && args.status !== "all" ? args.status : undefined,
      });
      return {
        destinations: [],
        topUps: topUpsRes.topUps,
        pagination: topUpsRes.pagination,
        bankAccounts: [],
        wallets: [],
        append: true,
      };
    }

    const destLimit = args?.includeAllCountries ? 15 : 50;
    const [destRes, topUpsRes, bankAccounts, wallets] = await Promise.all([
      getPaymentDestinationsApi(token, {
        includeAllCountries: args?.includeAllCountries,
        type: args?.destinationType,
        search: args?.destinationSearch,
        page: 1,
        limit: destLimit,
      }),
      getTopUpsApi(token, {
        page,
        limit,
        status: args?.status && args.status !== "all" ? args.status : undefined,
      }),
      getBankAccountsApi(token),
      getWalletsApi(token),
    ]);
    return {
      destinations: destRes.destinations,
      destinationsPagination: normalizeDestinationsPagination(
        destRes.pagination,
        destRes.destinations.length,
        1,
        destLimit
      ),
      topUps: topUpsRes.topUps,
      pagination: topUpsRes.pagination,
      bankAccounts,
      wallets,
      append: false,
    };
  } catch (err) {
    return rejectWithValue(
      toErrorMessage(err, "Failed to load top-up requests and destinations.")
    );
  }
});

export const createTopUpThunk = createAsyncThunk<
  TopUpRequestItem[],
  {
    requestedAmount: number;
    preferredPaymentMethod: "bank" | "wallet" | "both";
    requestedDestinationIds?: string[];
    selectedBankAccountIds?: string[];
    selectedWalletIds?: string[];
    notes?: string;
  },
  { rejectValue: string }
>("vendorPortal/createTopUp", async (payload, { getState, rejectWithValue }) => {
  try {
    const token = extractToken(getState);
    await createTopUpApi(token, payload);
    const refreshed = await getTopUpsApi(token, { limit: 40 });
    return refreshed.topUps;
  } catch (err) {
    return rejectWithValue(
      toErrorMessage(err, "Failed to create top-up request.")
    );
  }
});

export const submitPaymentConfirmationThunk = createAsyncThunk<
  TopUpRequestItem[],
  {
    topUpRequestId: string;
    payload: {
      amountPaid: number;
      paymentDestinationId: string;
      paymentMethod: "bank" | "wallet";
      transactionId: string;
      note?: string;
    };
    proofAsset: ProfilePhotoAsset;
  },
  { rejectValue: string }
>(
  "vendorPortal/submitPaymentConfirmation",
  async ({ topUpRequestId, payload, proofAsset }, { getState, rejectWithValue }) => {
    try {
      const token = extractToken(getState);
      await submitPaymentConfirmationApi(
        token,
        topUpRequestId,
        payload,
        proofAsset
      );
      const refreshed = await getTopUpsApi(token, { limit: 40 });
      return refreshed.topUps;
    } catch (err) {
      return rejectWithValue(
        toErrorMessage(err, "Failed to submit payment confirmation.")
      );
    }
  }
);

// =============================================================================
// INCOMING CLIENT PAYMENTS & WITHDRAWALS THUNKS
// =============================================================================

export const approveIncomingPaymentThunk = createAsyncThunk<
  void,
  string,
  { rejectValue: string }
>(
  "vendorPortal/approveIncomingPayment",
  async (paymentId, { getState, dispatch, rejectWithValue }) => {
    try {
      const token = extractToken(getState);
      await approveIncomingPaymentApi(token, paymentId);
      await dispatch(fetchDashboardBundleThunk());
    } catch (err) {
      return rejectWithValue(
        toErrorMessage(err, "Failed to approve incoming client payment.")
      );
    }
  }
);

export const rejectIncomingPaymentThunk = createAsyncThunk<
  void,
  { paymentId: string; reason?: string },
  { rejectValue: string }
>(
  "vendorPortal/rejectIncomingPayment",
  async ({ paymentId, reason }, { getState, dispatch, rejectWithValue }) => {
    try {
      const token = extractToken(getState);
      await rejectIncomingPaymentApi(token, paymentId, reason);
      await dispatch(fetchDashboardBundleThunk());
    } catch (err) {
      return rejectWithValue(
        toErrorMessage(err, "Failed to reject incoming client payment.")
      );
    }
  }
);

export const fetchWithdrawalsBundleThunk = createAsyncThunk<
  {
    withdrawals: VendorWithdrawalItem[];
    eligibility: VendorWithdrawalEligibilityReport | null;
    pagination: PaginationMeta;
    wallet?: VendorWalletSummary;
    bankAccounts?: VendorBankAccount[];
    wallets?: VendorPaymentWallet[];
    append: boolean;
  },
  {
    status?: string;
    page?: number;
    limit?: number;
    append?: boolean;
    silent?: boolean;
  } | void,
  { rejectValue: string }
>("vendorPortal/fetchWithdrawalsBundle", async (args, { getState, rejectWithValue }) => {
  try {
    const token = extractToken(getState);
    const append = Boolean(args?.append);
    const page = args?.page ?? 1;
    const limit = args?.limit ?? 20;

    if (append) {
      const wRes = await getWithdrawalsApi(token, {
        page,
        limit,
        status: args?.status && args.status !== "all" ? args.status : undefined,
      });
      return {
        withdrawals: wRes.withdrawals,
        eligibility: wRes.eligibility ?? null,
        pagination: wRes.pagination,
        append: true,
      };
    }

    const [wRes, wallet, bankAccounts, wallets] = await Promise.all([
      getWithdrawalsApi(token, {
        page,
        limit,
        status: args?.status && args.status !== "all" ? args.status : undefined,
      }),
      getVendorWalletApi(token),
      getBankAccountsApi(token),
      getWalletsApi(token),
    ]);
    return {
      withdrawals: wRes.withdrawals,
      eligibility: wRes.eligibility ?? null,
      pagination: wRes.pagination,
      wallet,
      bankAccounts,
      wallets,
      append: false,
    };
  } catch (err) {
    return rejectWithValue(
      toErrorMessage(err, "Failed to load commission withdrawals.")
    );
  }
});

export const createWithdrawalThunk = createAsyncThunk<
  {
    withdrawals: VendorWithdrawalItem[];
    eligibility: VendorWithdrawalEligibilityReport | null;
    pagination: PaginationMeta;
  },
  {
    amount: number;
    destinationType: "bank" | "wallet";
    selectedAccountId?: string;
    isManualDestination?: boolean;
    destinationDetails?: Record<string, unknown>;
    notes?: string;
  },
  { rejectValue: string }
>("vendorPortal/createWithdrawal", async (payload, { getState, rejectWithValue }) => {
  try {
    const token = extractToken(getState);
    await createWithdrawalApi(token, payload);
    const refreshed = await getWithdrawalsApi(token, { limit: 40 });
    return {
      withdrawals: refreshed.withdrawals,
      eligibility: refreshed.eligibility ?? null,
      pagination: refreshed.pagination,
    };
  } catch (err) {
    return rejectWithValue(
      toErrorMessage(err, "Failed to create withdrawal request.")
    );
  }
});

export const approveWithdrawalThunk = createAsyncThunk<
  void,
  string,
  { rejectValue: string }
>("vendorPortal/approveWithdrawal", async (withdrawalId, { getState, dispatch, rejectWithValue }) => {
  try {
    const token = extractToken(getState);
    await approveWithdrawalApi(token, withdrawalId);
    await Promise.all([
      dispatch(fetchDashboardBundleThunk()),
      dispatch(fetchWithdrawalsBundleThunk()),
    ]);
  } catch (err) {
    return rejectWithValue(
      toErrorMessage(err, "Failed to approve commission withdrawal.")
    );
  }
});

export const rejectWithdrawalThunk = createAsyncThunk<
  void,
  { withdrawalId: string; reason?: string },
  { rejectValue: string }
>(
  "vendorPortal/rejectWithdrawal",
  async ({ withdrawalId, reason }, { getState, dispatch, rejectWithValue }) => {
    try {
      const token = extractToken(getState);
      await rejectWithdrawalApi(token, withdrawalId, reason);
      await Promise.all([
        dispatch(fetchDashboardBundleThunk()),
        dispatch(fetchWithdrawalsBundleThunk()),
      ]);
    } catch (err) {
      return rejectWithValue(
        toErrorMessage(err, "Failed to reject commission withdrawal.")
      );
    }
  }
);

// =============================================================================
// TIERS BUNDLE THUNK
// =============================================================================

export const fetchTiersBundleThunk = createAsyncThunk<
  {
    tiers: VendorTierItem[];
    tierProgress: VendorTierProgress;
    monthlyHistory: VendorMonthlyHistoryItem[];
    tierMovements: TierMovementItem[];
  },
  { silent?: boolean } | void,
  { rejectValue: string }
>("vendorPortal/fetchTiersBundle", async (_, { getState, rejectWithValue }) => {
  try {
    const token = extractToken(getState);
    const [tiers, tierProgress, monthlyHistory, tierMovements] =
      await Promise.all([
        getTiersApi(token),
        getTierProgressApi(token),
        getMonthlyHistoryApi(token),
        getTierMovementsApi(token),
      ]);
    return { tiers, tierProgress, monthlyHistory, tierMovements };
  } catch (err) {
    return rejectWithValue(
      toErrorMessage(err, "Failed to load tier levels and progress.")
    );
  }
});

const vendorPortalSlice = createSlice({
  name: "vendorPortal",
  initialState,
  reducers: {
    clearPortalError: (state) => {
      state.error = null;
    },
    applyDashboardCoreSnapshot: (
      state,
      action: PayloadAction<DashboardCorePayload>
    ) => {
      state.wallet = action.payload.wallet;
      state.overviewStats = action.payload.overviewStats;
      state.topUps = action.payload.topUps;
      state.topUpsPagination = action.payload.topUpsPagination;
      state.incomingPayments = action.payload.incomingPayments;
      state.incomingPagination = action.payload.incomingPagination;
      state.withdrawals = action.payload.withdrawals;
      if (action.payload.withdrawalEligibility !== null) {
        state.withdrawalEligibility = action.payload.withdrawalEligibility;
      }
      state.withdrawalsPagination = action.payload.withdrawalsPagination;
      state.isLoadingDashboard = false;
      state.lastLoadedAt = Date.now();
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(hydratePortalCacheThunk.fulfilled, (state, action) => {
        const cached = action.payload;
        if (!cached || state.wallet !== null) return;
        state.wallet = cached.wallet;
        state.overviewStats = cached.overviewStats;
        state.topUps = cached.topUps ?? [];
        state.topUpsPagination = cached.topUpsPagination ?? state.topUpsPagination;
        state.incomingPayments = cached.incomingPayments ?? [];
        state.incomingPagination =
          cached.incomingPagination ?? state.incomingPagination;
        state.withdrawals = cached.withdrawals ?? [];
        state.withdrawalEligibility = cached.withdrawalEligibility ?? null;
        state.withdrawalsPagination =
          cached.withdrawalsPagination ?? state.withdrawalsPagination;
        state.tierProgress = cached.tierProgress ?? null;
        state.fcfsStatus = cached.fcfsStatus ?? null;
      })
      .addCase(fetchDashboardBundleThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.isLoadingDashboard = true;
          state.error = null;
        }
      })
      .addCase(fetchDashboardBundleThunk.fulfilled, (state, action) => {
        state.isLoadingDashboard = false;
        state.profile = action.payload.profile;
        state.bankAccounts =
          action.payload.profile.bankAccounts ?? state.bankAccounts;
        state.wallets = action.payload.profile.wallets ?? state.wallets;
        state.documents = action.payload.profile.documents ?? state.documents;
        state.wallet = action.payload.wallet;
        state.overviewStats = action.payload.overviewStats;
        state.ledgerTransactions = action.payload.ledgerTransactions;
        state.ledgerPagination = action.payload.ledgerPagination;
        state.topUps = action.payload.topUps;
        state.topUpsPagination = action.payload.topUpsPagination;
        state.incomingPayments = action.payload.incomingPayments;
        state.incomingPagination = action.payload.incomingPagination;
        state.withdrawals = action.payload.withdrawals;
        state.withdrawalEligibility = action.payload.withdrawalEligibility;
        state.withdrawalsPagination = action.payload.withdrawalsPagination;
        state.tierProgress = action.payload.tierProgress;
        state.fcfsStatus = action.payload.fcfsStatus;
        state.lastLoadedAt = Date.now();
        state.error = null;
      })
      .addCase(fetchDashboardBundleThunk.rejected, (state, action) => {
        state.isLoadingDashboard = false;
        if (!action.meta.arg?.silent) {
          state.error =
            action.payload ?? action.error.message ?? "Dashboard load failed.";
        }
      })
      .addCase(fetchOverviewStatsThunk.fulfilled, (state, action) => {
        state.overviewStats = action.payload;
      })
      .addCase(updateVendorProfileThunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(updateVendorProfileThunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.profile = action.payload;
      })
      .addCase(updateVendorProfileThunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload ?? action.error.message ?? null;
      })
      .addCase(fetchBankAccountsThunk.pending, (state) => {
        state.isLoadingBankAccounts = true;
      })
      .addCase(fetchBankAccountsThunk.fulfilled, (state, action) => {
        state.isLoadingBankAccounts = false;
        state.bankAccounts = action.payload;
      })
      .addCase(fetchBankAccountsThunk.rejected, (state, action) => {
        state.isLoadingBankAccounts = false;
        state.error = action.payload ?? null;
      })
      .addCase(addBankAccountThunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(addBankAccountThunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.bankAccounts = action.payload;
      })
      .addCase(addBankAccountThunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload ?? null;
      })
      .addCase(updateBankAccountThunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(updateBankAccountThunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.bankAccounts = action.payload;
      })
      .addCase(updateBankAccountThunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload ?? null;
      })
      .addCase(setDefaultBankAccountThunk.fulfilled, (state, action) => {
        state.bankAccounts = action.payload;
      })
      .addCase(deleteBankAccountThunk.fulfilled, (state, action) => {
        state.bankAccounts = action.payload;
      })
      .addCase(fetchWalletsThunk.pending, (state) => {
        state.isLoadingWallets = true;
      })
      .addCase(fetchWalletsThunk.fulfilled, (state, action) => {
        state.isLoadingWallets = false;
        state.wallets = action.payload;
      })
      .addCase(fetchWalletsThunk.rejected, (state, action) => {
        state.isLoadingWallets = false;
        state.error = action.payload ?? null;
      })
      .addCase(addWalletThunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(addWalletThunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.wallets = action.payload;
      })
      .addCase(addWalletThunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload ?? null;
      })
      .addCase(updateWalletThunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(updateWalletThunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.wallets = action.payload;
      })
      .addCase(updateWalletThunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload ?? null;
      })
      .addCase(setDefaultWalletThunk.fulfilled, (state, action) => {
        state.wallets = action.payload;
      })
      .addCase(deleteWalletThunk.fulfilled, (state, action) => {
        state.wallets = action.payload;
      })
      .addCase(fetchDocumentsThunk.pending, (state) => {
        state.isLoadingDocuments = true;
      })
      .addCase(fetchDocumentsThunk.fulfilled, (state, action) => {
        state.isLoadingDocuments = false;
        state.documents = action.payload;
      })
      .addCase(fetchDocumentsThunk.rejected, (state, action) => {
        state.isLoadingDocuments = false;
        state.error = action.payload ?? null;
      })
      .addCase(uploadDocumentThunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(uploadDocumentThunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.documents = [action.payload, ...state.documents];
      })
      .addCase(uploadDocumentThunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload ?? null;
      })
      .addCase(deleteDocumentThunk.fulfilled, (state, action) => {
        state.documents = state.documents.filter((d) => d.id !== action.payload);
      })
      .addCase(fetchPaymentDestinationsThunk.pending, (state, action) => {
        const isAppend = Boolean(action.meta.arg && action.meta.arg.append);
        if (isAppend) {
          state.isLoadingMoreDestinations = true;
        } else {
          state.isLoadingDestinations = true;
        }
      })
      .addCase(fetchPaymentDestinationsThunk.fulfilled, (state, action) => {
        state.isLoadingDestinations = false;
        state.isLoadingMoreDestinations = false;
        state.destinationsPagination = action.payload.pagination;
        if (action.payload.append) {
          const seen = new Set(state.destinations.map((d) => d.id));
          const fresh = action.payload.destinations.filter((d) => !seen.has(d.id));
          state.destinations = [...state.destinations, ...fresh];
        } else {
          state.destinations = action.payload.destinations;
        }
      })
      .addCase(fetchPaymentDestinationsThunk.rejected, (state, action) => {
        state.isLoadingDestinations = false;
        state.isLoadingMoreDestinations = false;
        if (!action.meta.aborted) {
          state.error = action.payload ?? null;
        }
      })
      .addCase(fetchTopUpsBundleThunk.pending, (state, action) => {
        const isAppend = Boolean(action.meta.arg && action.meta.arg.append);
        const isSilent = Boolean(action.meta.arg && action.meta.arg.silent);
        if (!isSilent) {
          if (isAppend) state.isLoadingMoreTopUps = true;
          else state.isLoadingTopUps = true;
        }
      })
      .addCase(fetchTopUpsBundleThunk.fulfilled, (state, action) => {
        state.isLoadingTopUps = false;
        state.isLoadingMoreTopUps = false;
        state.topUpsPagination = action.payload.pagination;
        if (action.payload.append) {
          const seen = new Set(state.topUps.map((t) => t.id));
          const fresh = action.payload.topUps.filter((t) => !seen.has(t.id));
          state.topUps = [...state.topUps, ...fresh];
        } else {
          state.destinations = action.payload.destinations;
          if (action.payload.destinationsPagination) {
            state.destinationsPagination = action.payload.destinationsPagination;
          }
          state.topUps = action.payload.topUps;
          state.bankAccounts = action.payload.bankAccounts;
          state.wallets = action.payload.wallets;
        }
      })
      .addCase(fetchTopUpsBundleThunk.rejected, (state, action) => {
        state.isLoadingTopUps = false;
        state.isLoadingMoreTopUps = false;
        if (!action.meta.arg?.silent) {
          state.error = action.payload ?? null;
        }
      })
      .addCase(createTopUpThunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(createTopUpThunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.topUps = action.payload;
      })
      .addCase(createTopUpThunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload ?? null;
      })
      .addCase(submitPaymentConfirmationThunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(submitPaymentConfirmationThunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.topUps = action.payload;
      })
      .addCase(submitPaymentConfirmationThunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload ?? null;
      })
      .addCase(approveIncomingPaymentThunk.pending, (state, action) => {
        state.actionPendingId = action.meta.arg;
        state.error = null;
      })
      .addCase(approveIncomingPaymentThunk.fulfilled, (state) => {
        state.actionPendingId = null;
      })
      .addCase(approveIncomingPaymentThunk.rejected, (state, action) => {
        state.actionPendingId = null;
        state.error = action.payload ?? null;
      })
      .addCase(rejectIncomingPaymentThunk.pending, (state, action) => {
        state.actionPendingId = action.meta.arg.paymentId;
        state.error = null;
      })
      .addCase(rejectIncomingPaymentThunk.fulfilled, (state) => {
        state.actionPendingId = null;
      })
      .addCase(rejectIncomingPaymentThunk.rejected, (state, action) => {
        state.actionPendingId = null;
        state.error = action.payload ?? null;
      })
      .addCase(fetchWithdrawalsBundleThunk.pending, (state, action) => {
        const isAppend = Boolean(action.meta.arg && action.meta.arg.append);
        const isSilent = Boolean(action.meta.arg && action.meta.arg.silent);
        if (!isSilent) {
          if (isAppend) state.isLoadingMoreWithdrawals = true;
          else state.isLoadingWithdrawals = true;
        }
      })
      .addCase(fetchWithdrawalsBundleThunk.fulfilled, (state, action) => {
        state.isLoadingWithdrawals = false;
        state.isLoadingMoreWithdrawals = false;
        state.withdrawalsPagination = action.payload.pagination;
        if (action.payload.eligibility !== undefined) {
          state.withdrawalEligibility = action.payload.eligibility;
        }
        if (action.payload.append) {
          const seen = new Set(state.withdrawals.map((w) => w.id));
          const fresh = action.payload.withdrawals.filter((w) => !seen.has(w.id));
          state.withdrawals = [...state.withdrawals, ...fresh];
        } else {
          state.withdrawals = action.payload.withdrawals;
          if (action.payload.wallet) state.wallet = action.payload.wallet;
          if (action.payload.bankAccounts) state.bankAccounts = action.payload.bankAccounts;
          if (action.payload.wallets) state.wallets = action.payload.wallets;
        }
      })
      .addCase(fetchWithdrawalsBundleThunk.rejected, (state, action) => {
        state.isLoadingWithdrawals = false;
        state.isLoadingMoreWithdrawals = false;
        if (!action.meta.arg?.silent) {
          state.error = action.payload ?? null;
        }
      })
      .addCase(fetchLedgerTransactionsThunk.pending, (state, action) => {
        const isAppend = Boolean(action.meta.arg && action.meta.arg.append);
        const isSilent = Boolean(action.meta.arg && action.meta.arg.silent);
        if (!isSilent) {
          if (isAppend) state.isLoadingMoreLedger = true;
          else state.isLoadingLedger = true;
        }
      })
      .addCase(fetchLedgerTransactionsThunk.fulfilled, (state, action) => {
        state.isLoadingLedger = false;
        state.isLoadingMoreLedger = false;
        state.ledgerPagination = action.payload.pagination;
        if (action.payload.append) {
          const seen = new Set(state.ledgerTransactions.map((t) => t.id));
          const fresh = action.payload.transactions.filter((t) => !seen.has(t.id));
          state.ledgerTransactions = [...state.ledgerTransactions, ...fresh];
        } else {
          state.ledgerTransactions = action.payload.transactions;
        }
      })
      .addCase(fetchLedgerTransactionsThunk.rejected, (state, action) => {
        state.isLoadingLedger = false;
        state.isLoadingMoreLedger = false;
        if (!action.meta.arg?.silent) state.error = action.payload ?? null;
      })
      .addCase(fetchIncomingPaymentsThunk.pending, (state, action) => {
        const isAppend = Boolean(action.meta.arg && action.meta.arg.append);
        const isSilent = Boolean(action.meta.arg && action.meta.arg.silent);
        if (!isSilent) {
          if (isAppend) state.isLoadingMoreIncoming = true;
          else state.isLoadingIncoming = true;
        }
      })
      .addCase(fetchIncomingPaymentsThunk.fulfilled, (state, action) => {
        state.isLoadingIncoming = false;
        state.isLoadingMoreIncoming = false;
        state.incomingPagination = action.payload.pagination;
        if (action.payload.append) {
          const seen = new Set(state.incomingPayments.map((t) => t.id));
          const fresh = action.payload.transactions.filter((t) => !seen.has(t.id));
          state.incomingPayments = [...state.incomingPayments, ...fresh];
        } else {
          state.incomingPayments = action.payload.transactions;
        }
      })
      .addCase(fetchIncomingPaymentsThunk.rejected, (state, action) => {
        state.isLoadingIncoming = false;
        state.isLoadingMoreIncoming = false;
        if (!action.meta.arg?.silent) state.error = action.payload ?? null;
      })
      .addCase(createWithdrawalThunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(createWithdrawalThunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.withdrawals = action.payload.withdrawals;
        state.withdrawalsPagination = action.payload.pagination;
        if (action.payload.eligibility !== undefined) {
          state.withdrawalEligibility = action.payload.eligibility;
        }
      })
      .addCase(createWithdrawalThunk.rejected, (state, action) => {
        state.isSaving = false;
        state.error = action.payload ?? null;
      })
      .addCase(approveWithdrawalThunk.pending, (state, action) => {
        state.actionPendingId = action.meta.arg;
        state.error = null;
      })
      .addCase(approveWithdrawalThunk.fulfilled, (state) => {
        state.actionPendingId = null;
      })
      .addCase(approveWithdrawalThunk.rejected, (state, action) => {
        state.actionPendingId = null;
        state.error = action.payload ?? null;
      })
      .addCase(rejectWithdrawalThunk.pending, (state, action) => {
        state.actionPendingId = action.meta.arg.withdrawalId;
        state.error = null;
      })
      .addCase(rejectWithdrawalThunk.fulfilled, (state) => {
        state.actionPendingId = null;
      })
      .addCase(rejectWithdrawalThunk.rejected, (state, action) => {
        state.actionPendingId = null;
        state.error = action.payload ?? null;
      })
      .addCase(fetchTiersBundleThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.isLoadingTiers = true;
        }
      })
      .addCase(fetchTiersBundleThunk.fulfilled, (state, action) => {
        state.isLoadingTiers = false;
        state.tiers = action.payload.tiers;
        state.tierProgress = action.payload.tierProgress;
        state.monthlyHistory = action.payload.monthlyHistory;
        state.tierMovements = action.payload.tierMovements;
      })
      .addCase(fetchTiersBundleThunk.rejected, (state, action) => {
        state.isLoadingTiers = false;
        if (!action.meta.arg?.silent) {
          state.error = action.payload ?? null;
        }
      })
      .addCase(fetchCommissionTransactionsThunk.pending, (state, action) => {
        const isAppend = Boolean(action.meta.arg && action.meta.arg.append);
        const isSilent = Boolean(action.meta.arg && action.meta.arg.silent);
        if (!isSilent) {
          if (isAppend) {
            state.isLoadingMoreCommission = true;
          } else {
            state.isLoadingCommission = true;
          }
          state.commissionError = null;
        }
      })
      .addCase(fetchCommissionTransactionsThunk.fulfilled, (state, action) => {
        state.isLoadingCommission = false;
        state.isLoadingMoreCommission = false;
        state.commissionSummary = action.payload.summary;
        state.commissionPagination = action.payload.pagination;
        if (action.payload.append) {
          const existingIds = new Set(
            state.commissionTransactions.map((t) => t.id)
          );
          const fresh = action.payload.transactions.filter(
            (t) => !existingIds.has(t.id)
          );
          state.commissionTransactions = [
            ...state.commissionTransactions,
            ...fresh,
          ];
        } else {
          state.commissionTransactions = action.payload.transactions;
        }
      })
      .addCase(fetchCommissionTransactionsThunk.rejected, (state, action) => {
        state.isLoadingCommission = false;
        state.isLoadingMoreCommission = false;
        if (!action.meta.arg?.silent) {
          state.commissionError = action.payload ?? null;
        }
      })
      .addCase(signOutVendorThunk.fulfilled, () => initialState)
      .addCase(signOutVendorThunk.rejected, () => initialState);
  },
});

export const { clearPortalError, applyDashboardCoreSnapshot } =
  vendorPortalSlice.actions;
export default vendorPortalSlice.reducer;
