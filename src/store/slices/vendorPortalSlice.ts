import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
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
  commissionTransactions: CommissionTransactionItem[];
  commissionSummary: CommissionTransactionsSummary | null;
  commissionPagination: PaginationMeta;
  isLoadingCommission: boolean;
  isLoadingMoreCommission: boolean;
  commissionError: string | null;
  bankAccounts: VendorBankAccount[];
  wallets: VendorPaymentWallet[];
  documents: VendorDocumentItem[];
  destinations: CompanyPaymentDestination[];
  topUps: TopUpRequestItem[];
  incomingPayments: ClientPaymentRequestItem[];
  withdrawals: VendorWithdrawalItem[];
  tiers: VendorTierItem[];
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

const initialState: VendorPortalState = {
  profile: null,
  wallet: null,
  overviewStats: null,
  ledgerTransactions: [],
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
  wallets: [],
  documents: [],
  destinations: [],
  topUps: [],
  incomingPayments: [],
  withdrawals: [],
  tiers: [],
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

const extractToken = (getState: () => unknown): string => {
  const token = (getState() as { vendorAuth?: { token?: string | null } })
    ?.vendorAuth?.token;
  if (!token) {
    throw new Error("Please sign in to access vendor features.");
  }
  return token;
};

const toErrorMessage = (err: unknown, fallback: string): string =>
  err instanceof Error ? err.message : fallback;

export const fetchDashboardBundleThunk = createAsyncThunk<
  {
    profile: ExtendedVendorProfile;
    wallet: VendorWalletSummary;
    overviewStats: VendorOverviewStats;
    ledgerTransactions: WalletLedgerTransaction[];
    topUps: TopUpRequestItem[];
    incomingPayments: ClientPaymentRequestItem[];
    withdrawals: VendorWithdrawalItem[];
    tierProgress: VendorTierProgress;
    fcfsStatus: FcfsQueueStatus;
  },
  { timeframe?: "today" | "week" | "month" | "year" | "all"; silent?: boolean } | void,
  { rejectValue: string }
>("vendorPortal/fetchDashboardBundle", async (args, { getState, dispatch, rejectWithValue }) => {
  try {
    const token = extractToken(getState);
    const timeframe = args?.timeframe ?? "month";

    const [
      profile,
      wallet,
      overviewStats,
      ledgerRes,
      topUpsRes,
      incomingRes,
      withdrawalsRes,
      tierProgress,
      fcfsStatus,
    ] = await Promise.all([
      getVendorFullProfileApi(token),
      getVendorWalletApi(token),
      getVendorOverviewStatsApi(token, timeframe),
      getVendorWalletTransactionsApi(token, { limit: 40 }),
      getTopUpsApi(token, { limit: 30 }),
      getIncomingPaymentRequestsApi(token, { limit: 30 }),
      getWithdrawalsApi(token, { limit: 30 }),
      getTierProgressApi(token),
      getFcfsStatusApi(token),
    ]);

    dispatch(syncVendorProfileLocally(profile));

    return {
      profile,
      wallet,
      overviewStats,
      ledgerTransactions: ledgerRes.transactions,
      topUps: topUpsRes.topUps,
      incomingPayments: incomingRes.transactions,
      withdrawals: withdrawalsRes.withdrawals,
      tierProgress,
      fcfsStatus,
    };
  } catch (err) {
    return rejectWithValue(
      toErrorMessage(err, "Failed to load vendor dashboard data.")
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

export const fetchTopUpsBundleThunk = createAsyncThunk<
  {
    destinations: CompanyPaymentDestination[];
    topUps: TopUpRequestItem[];
    bankAccounts: VendorBankAccount[];
    wallets: VendorPaymentWallet[];
  },
  { includeAllCountries?: boolean; silent?: boolean } | void,
  { rejectValue: string }
>("vendorPortal/fetchTopUpsBundle", async (args, { getState, rejectWithValue }) => {
  try {
    const token = extractToken(getState);
    const [destRes, topUpsRes, bankAccounts, wallets] = await Promise.all([
      getPaymentDestinationsApi(token, {
        includeAllCountries: args?.includeAllCountries,
      }),
      getTopUpsApi(token, { limit: 40 }),
      getBankAccountsApi(token),
      getWalletsApi(token),
    ]);
    return {
      destinations: destRes.destinations,
      topUps: topUpsRes.topUps,
      bankAccounts,
      wallets,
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
    wallet: VendorWalletSummary;
    bankAccounts: VendorBankAccount[];
    wallets: VendorPaymentWallet[];
  },
  { silent?: boolean } | void,
  { rejectValue: string }
>("vendorPortal/fetchWithdrawalsBundle", async (_, { getState, rejectWithValue }) => {
  try {
    const token = extractToken(getState);
    const [wRes, wallet, bankAccounts, wallets] = await Promise.all([
      getWithdrawalsApi(token, { limit: 40 }),
      getVendorWalletApi(token),
      getBankAccountsApi(token),
      getWalletsApi(token),
    ]);
    return {
      withdrawals: wRes.withdrawals,
      wallet,
      bankAccounts,
      wallets,
    };
  } catch (err) {
    return rejectWithValue(
      toErrorMessage(err, "Failed to load commission withdrawals.")
    );
  }
});

export const createWithdrawalThunk = createAsyncThunk<
  VendorWithdrawalItem[],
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
    return refreshed.withdrawals;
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
  },
  extraReducers: (builder) => {
    builder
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
        state.topUps = action.payload.topUps;
        state.incomingPayments = action.payload.incomingPayments;
        state.withdrawals = action.payload.withdrawals;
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
      .addCase(fetchBankAccountsThunk.fulfilled, (state, action) => {
        state.bankAccounts = action.payload;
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
      .addCase(updateBankAccountThunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.bankAccounts = action.payload;
      })
      .addCase(setDefaultBankAccountThunk.fulfilled, (state, action) => {
        state.bankAccounts = action.payload;
      })
      .addCase(deleteBankAccountThunk.fulfilled, (state, action) => {
        state.bankAccounts = action.payload;
      })
      .addCase(fetchWalletsThunk.fulfilled, (state, action) => {
        state.wallets = action.payload;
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
      .addCase(updateWalletThunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.wallets = action.payload;
      })
      .addCase(setDefaultWalletThunk.fulfilled, (state, action) => {
        state.wallets = action.payload;
      })
      .addCase(deleteWalletThunk.fulfilled, (state, action) => {
        state.wallets = action.payload;
      })
      .addCase(fetchDocumentsThunk.fulfilled, (state, action) => {
        state.documents = action.payload;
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
      .addCase(fetchTopUpsBundleThunk.fulfilled, (state, action) => {
        state.destinations = action.payload.destinations;
        state.topUps = action.payload.topUps;
        state.bankAccounts = action.payload.bankAccounts;
        state.wallets = action.payload.wallets;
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
      .addCase(fetchWithdrawalsBundleThunk.fulfilled, (state, action) => {
        state.withdrawals = action.payload.withdrawals;
        state.wallet = action.payload.wallet;
        state.bankAccounts = action.payload.bankAccounts;
        state.wallets = action.payload.wallets;
      })
      .addCase(createWithdrawalThunk.pending, (state) => {
        state.isSaving = true;
        state.error = null;
      })
      .addCase(createWithdrawalThunk.fulfilled, (state, action) => {
        state.isSaving = false;
        state.withdrawals = action.payload;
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
      .addCase(fetchTiersBundleThunk.fulfilled, (state, action) => {
        state.tiers = action.payload.tiers;
        state.tierProgress = action.payload.tierProgress;
        state.monthlyHistory = action.payload.monthlyHistory;
        state.tierMovements = action.payload.tierMovements;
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

export const { clearPortalError } = vendorPortalSlice.actions;
export default vendorPortalSlice.reducer;
