import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import { DEFAULT_STALE_TIME_MS, isCacheFresh } from "@/lib/queryCache";
import type {
  ClientWithdrawalRecord,
  PaginationMeta,
  PaymentConfirmationRecord,
  PaymentDestinationRecord,
  TopUpRequestRecord,
  VendorWithdrawalRecord,
} from "@/types/api";

export type PaymentTabKey =
  | "topups"
  | "confirmations"
  | "client-withdrawals"
  | "vendor-withdrawals"
  | "destinations";

interface ClientWithdrawalDetail {
  withdrawal: ClientWithdrawalRecord;
  clientFinancials: {
    currentBalance: number;
    totalVolume: number;
    totalApprovedVolume: number;
    totalVendorCommission: number;
    totalTransactionsCount: number;
  };
  transactionHistory: Array<{
    transactionId: string;
    amount: number;
    approvedAmount: number;
    paymentMethod: string;
    status: string;
    vendor: { id?: string | null; name: string; email: string };
    vendorTier: string;
    commissionRate: number;
    commissionAmount: number;
    externalTransactionId: string;
    createdAt: string;
  }>;
}

interface PaymentsState {
  topUps: TopUpRequestRecord[];
  topUpsPagination: PaginationMeta;
  confirmations: PaymentConfirmationRecord[];
  confirmationsPagination: PaginationMeta;
  destinations: PaymentDestinationRecord[];
  destinationsPagination: PaginationMeta;
  vendorWithdrawals: VendorWithdrawalRecord[];
  vendorWithdrawalsStats: Record<string, number> | null;
  clientWithdrawals: ClientWithdrawalRecord[];
  clientWithdrawalsStats: Record<string, number> | null;
  selectedClientWithdrawal: ClientWithdrawalDetail | null;
  tabLoading: Record<PaymentTabKey, boolean>;
  tabRefreshing: Record<PaymentTabKey, boolean>;
  tabQueryKey: Record<PaymentTabKey, string | null>;
  tabLastFetchedAt: Record<PaymentTabKey, number | null>;
  detailLoading: boolean;
  savingDestination: boolean;
  pendingActionById: Record<string, string>;
  error: string | null;
}

const initialTabFlags = (): Record<PaymentTabKey, boolean> => ({
  topups: false,
  confirmations: false,
  "client-withdrawals": false,
  "vendor-withdrawals": false,
  destinations: false,
});

const initialTabNullable = <T,>(): Record<PaymentTabKey, T | null> => ({
  topups: null,
  confirmations: null,
  "client-withdrawals": null,
  "vendor-withdrawals": null,
  destinations: null,
});

const initialState: PaymentsState = {
  topUps: [],
  topUpsPagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
  confirmations: [],
  confirmationsPagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
  destinations: [],
  destinationsPagination: { page: 1, limit: 25, total: 0, totalPages: 1 },
  vendorWithdrawals: [],
  vendorWithdrawalsStats: null,
  clientWithdrawals: [],
  clientWithdrawalsStats: null,
  selectedClientWithdrawal: null,
  tabLoading: initialTabFlags(),
  tabRefreshing: initialTabFlags(),
  tabQueryKey: initialTabNullable<string>(),
  tabLastFetchedAt: initialTabNullable<number>(),
  detailLoading: false,
  savingDestination: false,
  pendingActionById: {},
  error: null,
};

const shouldFetchTab = (
  state: PaymentsState,
  tab: PaymentTabKey,
  queryKey: string,
  hasData: boolean,
  params?: { force?: boolean; silent?: boolean }
) => {
  if (params?.force || params?.silent) return true;
  if (
    hasData &&
    state.tabQueryKey[tab] === queryKey &&
    isCacheFresh(state.tabLastFetchedAt[tab], DEFAULT_STALE_TIME_MS)
  ) {
    return false;
  }
  return true;
};

export const fetchTopUpsThunk = createAsyncThunk<
  {
    topUps: TopUpRequestRecord[];
    pagination: PaginationMeta;
    queryKey: string;
  },
  {
    status?: string;
    page?: number;
    limit?: number;
    silent?: boolean;
    force?: boolean;
  } | void,
  { state: { payments: PaymentsState } }
>(
  "payments/fetchTopUps",
  async (params = {}, { signal }) => {
    const p = params ?? {};
    const qs = new URLSearchParams();
    if (p.status && p.status !== "all") qs.set("status", p.status);
    if (p.page) qs.set("page", String(p.page));
    if (p.limit) qs.set("limit", String(p.limit));
    const res = await apiRequest<{
      topUps: TopUpRequestRecord[];
      pagination: PaginationMeta;
    }>(`/admin/topups${qs.toString() ? `?${qs.toString()}` : ""}`, { signal });
    return {
      ...res,
      queryKey: `${p.status || "all"}|${p.page || 1}|${p.limit || 20}`,
    };
  },
  {
    condition: (params, { getState }) => {
      const p = params ?? {};
      const { payments } = getState();
      return shouldFetchTab(
        payments,
        "topups",
        `${p.status || "all"}|${p.page || 1}|${p.limit || 20}`,
        payments.topUps.length > 0,
        p
      );
    },
  }
);

export const respondTopUpThunk = createAsyncThunk(
  "payments/respondTopUp",
  async (payload: {
    id: string;
    selectedDestinationIds: string[];
    destinationAllocations?: Array<{ destinationId: string; amount: number }>;
    approvedAmount?: number;
    adminMessage?: string;
  }) => {
    await apiRequest(`/admin/topups/${payload.id}/respond`, {
      method: "POST",
      body: {
        selectedDestinationIds: payload.selectedDestinationIds,
        ...(payload.destinationAllocations &&
        payload.destinationAllocations.length > 0
          ? { destinationAllocations: payload.destinationAllocations }
          : {}),
        approvedAmount: payload.approvedAmount,
        adminMessage: payload.adminMessage,
      },
    });
    return payload.id;
  }
);

export const fetchConfirmationsThunk = createAsyncThunk<
  {
    confirmations: PaymentConfirmationRecord[];
    pagination: PaginationMeta;
    queryKey: string;
  },
  {
    status?: string;
    page?: number;
    limit?: number;
    silent?: boolean;
    force?: boolean;
  } | void,
  { state: { payments: PaymentsState } }
>(
  "payments/fetchConfirmations",
  async (params = {}, { signal }) => {
    const p = params ?? {};
    const qs = new URLSearchParams();
    if (p.status && p.status !== "all") qs.set("status", p.status);
    if (p.page) qs.set("page", String(p.page));
    if (p.limit) qs.set("limit", String(p.limit));
    const res = await apiRequest<{
      confirmations: PaymentConfirmationRecord[];
      pagination: PaginationMeta;
    }>(
      `/admin/payment-confirmations${qs.toString() ? `?${qs.toString()}` : ""}`,
      { signal }
    );
    return {
      ...res,
      queryKey: `${p.status || "all"}|${p.page || 1}|${p.limit || 20}`,
    };
  },
  {
    condition: (params, { getState }) => {
      const p = params ?? {};
      const { payments } = getState();
      return shouldFetchTab(
        payments,
        "confirmations",
        `${p.status || "all"}|${p.page || 1}|${p.limit || 20}`,
        payments.confirmations.length > 0,
        p
      );
    },
  }
);

export const approveConfirmationThunk = createAsyncThunk(
  "payments/approveConfirmation",
  async (id: string) => {
    await apiRequest(`/admin/payment-confirmations/${id}/approve`, {
      method: "POST",
    });
    return id;
  }
);

export const rejectConfirmationThunk = createAsyncThunk(
  "payments/rejectConfirmation",
  async (payload: { id: string; rejectionReason: string }) => {
    await apiRequest(`/admin/payment-confirmations/${payload.id}/reject`, {
      method: "POST",
      body: { rejectionReason: payload.rejectionReason },
    });
    return payload.id;
  }
);

export const fetchDestinationsThunk = createAsyncThunk<
  {
    destinations: PaymentDestinationRecord[];
    pagination?: PaginationMeta;
    queryKey: string;
  },
  {
    type?: string;
    search?: string;
    isActive?: string;
    countryIso?: string;
    countryCode?: string;
    page?: number;
    limit?: number;
    silent?: boolean;
    force?: boolean;
  } | void,
  { state: { payments: PaymentsState } }
>(
  "payments/fetchDestinations",
  async (params = {}, { signal }) => {
    const p = params ?? {};
    const qs = new URLSearchParams();
    if (p.type && p.type !== "all") qs.set("type", p.type);
    if (p.search?.trim()) qs.set("search", p.search.trim());
    if (p.isActive && p.isActive !== "all") qs.set("isActive", p.isActive);
    if (p.countryIso?.trim()) {
      qs.set("countryIso", p.countryIso.trim().toUpperCase());
    }
    if (p.countryCode?.trim()) qs.set("countryCode", p.countryCode.trim());
    qs.set("page", String(p.page || 1));
    qs.set("limit", String(p.limit || 25));
    const res = await apiRequest<{
      destinations: PaymentDestinationRecord[];
      pagination?: PaginationMeta;
    }>(`/admin/payment-destinations?${qs.toString()}`, { signal });
    return {
      ...res,
      queryKey: `${p.type || "all"}|${(p.search || "").trim()}|${p.isActive || "all"}|${p.page || 1}|${p.limit || 25}`,
    };
  },
  {
    condition: (params, { getState }) => {
      const p = params ?? {};
      const { payments } = getState();
      const key = `${p.type || "all"}|${(p.search || "").trim()}|${p.isActive || "all"}|${p.page || 1}|${p.limit || 25}`;
      return shouldFetchTab(
        payments,
        "destinations",
        key,
        payments.destinations.length > 0,
        p
      );
    },
  }
);

export const createDestinationThunk = createAsyncThunk(
  "payments/createDestination",
  async (formData: FormData) =>
    apiRequest<{ destination: PaymentDestinationRecord }>(
      "/admin/payment-destinations",
      {
        method: "POST",
        body: formData,
        isFormData: true,
      }
    )
);

export const updateDestinationThunk = createAsyncThunk(
  "payments/updateDestination",
  async (payload: { id: string; formData: FormData }) =>
    apiRequest<{ destination: PaymentDestinationRecord }>(
      `/admin/payment-destinations/${payload.id}`,
      {
        method: "PATCH",
        body: payload.formData,
        isFormData: true,
      }
    )
);

export const toggleDestinationThunk = createAsyncThunk(
  "payments/toggleDestination",
  async (id: string) =>
    apiRequest<{ destination: PaymentDestinationRecord }>(
      `/admin/payment-destinations/${id}/toggle`,
      { method: "PATCH" }
    )
);

export const deleteDestinationThunk = createAsyncThunk(
  "payments/deleteDestination",
  async (id: string) => {
    await apiRequest(`/admin/payment-destinations/${id}`, { method: "DELETE" });
    return id;
  }
);

export const fetchVendorWithdrawalsThunk = createAsyncThunk<
  {
    withdrawals: VendorWithdrawalRecord[];
    stats: Record<string, number>;
    queryKey: string;
  },
  {
    status?: string;
    search?: string;
    page?: number;
    silent?: boolean;
    force?: boolean;
  } | void,
  { state: { payments: PaymentsState } }
>(
  "payments/fetchVendorWithdrawals",
  async (params = {}, { signal }) => {
    const p = params ?? {};
    const qs = new URLSearchParams();
    if (p.status && p.status !== "all") qs.set("status", p.status);
    if (p.search?.trim()) qs.set("search", p.search.trim());
    if (p.page) qs.set("page", String(p.page));
    const res = await apiRequest<{
      withdrawals: VendorWithdrawalRecord[];
      stats: Record<string, number>;
    }>(`/admin/withdrawals${qs.toString() ? `?${qs.toString()}` : ""}`, {
      signal,
    });
    return {
      ...res,
      queryKey: `${p.status || "all"}|${(p.search || "").trim()}|${p.page || 1}`,
    };
  },
  {
    condition: (params, { getState }) => {
      const p = params ?? {};
      const { payments } = getState();
      return shouldFetchTab(
        payments,
        "vendor-withdrawals",
        `${p.status || "all"}|${(p.search || "").trim()}|${p.page || 1}`,
        payments.vendorWithdrawals.length > 0,
        p
      );
    },
  }
);

export const sendVendorWithdrawalPaymentThunk = createAsyncThunk(
  "payments/sendVendorWithdrawal",
  async (payload: { id: string; formData: FormData }) => {
    await apiRequest(`/admin/withdrawals/${payload.id}/send-payment`, {
      method: "POST",
      body: payload.formData,
      isFormData: true,
    });
    return payload.id;
  }
);

export const rejectVendorWithdrawalThunk = createAsyncThunk(
  "payments/rejectVendorWithdrawal",
  async (payload: { id: string; rejectionReason?: string }) => {
    await apiRequest(`/admin/withdrawals/${payload.id}/reject`, {
      method: "POST",
      body: { rejectionReason: payload.rejectionReason || "" },
    });
    return payload.id;
  }
);

export const fetchClientWithdrawalsThunk = createAsyncThunk<
  {
    withdrawals: ClientWithdrawalRecord[];
    stats: Record<string, number>;
    queryKey: string;
  },
  {
    status?: string;
    search?: string;
    page?: number;
    silent?: boolean;
    force?: boolean;
  } | void,
  { state: { payments: PaymentsState } }
>(
  "payments/fetchClientWithdrawals",
  async (params = {}, { signal }) => {
    const p = params ?? {};
    const qs = new URLSearchParams();
    if (p.status && p.status !== "all") qs.set("status", p.status);
    if (p.search?.trim()) qs.set("search", p.search.trim());
    if (p.page) qs.set("page", String(p.page));
    const res = await apiRequest<{
      withdrawals: ClientWithdrawalRecord[];
      stats: Record<string, number>;
    }>(
      `/admin/client-withdrawals${qs.toString() ? `?${qs.toString()}` : ""}`,
      { signal }
    );
    return {
      ...res,
      queryKey: `${p.status || "all"}|${(p.search || "").trim()}|${p.page || 1}`,
    };
  },
  {
    condition: (params, { getState }) => {
      const p = params ?? {};
      const { payments } = getState();
      return shouldFetchTab(
        payments,
        "client-withdrawals",
        `${p.status || "all"}|${(p.search || "").trim()}|${p.page || 1}`,
        payments.clientWithdrawals.length > 0,
        p
      );
    },
  }
);

export const fetchClientWithdrawalDetailThunk = createAsyncThunk<
  ClientWithdrawalDetail,
  string | { id: string; silent?: boolean }
>("payments/fetchClientWithdrawalDetail", async (payload, { signal }) => {
  const id = typeof payload === "string" ? payload : payload.id;
  return apiRequest<ClientWithdrawalDetail>(`/admin/client-withdrawals/${id}`, {
    signal,
  });
});

export const sendClientWithdrawalPaymentThunk = createAsyncThunk(
  "payments/sendClientWithdrawal",
  async (payload: { id: string; formData: FormData }) => {
    await apiRequest(`/admin/client-withdrawals/${payload.id}/send-payment`, {
      method: "POST",
      body: payload.formData,
      isFormData: true,
    });
    return payload.id;
  }
);

const paymentsSlice = createSlice({
  name: "payments",
  initialState,
  reducers: {
    clearSelectedClientWithdrawal(state) {
      state.selectedClientWithdrawal = null;
    },
  },
  extraReducers: (builder) => {
    builder
      // Top-Ups
      .addCase(fetchTopUpsThunk.pending, (state, action) => {
        const silent = Boolean(action.meta.arg?.silent);
        if (state.topUps.length > 0) {
          if (!silent) {
            state.tabRefreshing.topups = true;
            state.error = null;
          }
        } else if (!silent) {
          state.tabLoading.topups = true;
          state.error = null;
        }
      })
      .addCase(fetchTopUpsThunk.fulfilled, (state, action) => {
        state.tabLoading.topups = false;
        state.tabRefreshing.topups = false;
        state.topUps = action.payload.topUps || [];
        state.topUpsPagination = action.payload.pagination || state.topUpsPagination;
        state.tabQueryKey.topups = action.payload.queryKey;
        state.tabLastFetchedAt.topups = Date.now();
      })
      .addCase(fetchTopUpsThunk.rejected, (state, action) => {
        state.tabLoading.topups = false;
        state.tabRefreshing.topups = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
          state.error = action.error.message || "Failed to load top-ups.";
        }
      })
      .addCase(respondTopUpThunk.pending, (state, action) => {
        state.pendingActionById[action.meta.arg.id] = "respond";
        state.error = null;
      })
      .addCase(respondTopUpThunk.fulfilled, (state, action) => {
        delete state.pendingActionById[action.meta.arg.id];
        state.topUps = state.topUps.map((tu) =>
          tu.id === action.payload
            ? { ...tu, status: "AWAITING_PAYMENT" }
            : tu
        );
      })
      .addCase(respondTopUpThunk.rejected, (state, action) => {
        delete state.pendingActionById[action.meta.arg.id];
        state.error = action.error.message || "Failed to assign destinations.";
      })
      // Confirmations
      .addCase(fetchConfirmationsThunk.pending, (state, action) => {
        const silent = Boolean(action.meta.arg?.silent);
        if (state.confirmations.length > 0) {
          if (!silent) {
            state.tabRefreshing.confirmations = true;
            state.error = null;
          }
        } else if (!silent) {
          state.tabLoading.confirmations = true;
          state.error = null;
        }
      })
      .addCase(fetchConfirmationsThunk.fulfilled, (state, action) => {
        state.tabLoading.confirmations = false;
        state.tabRefreshing.confirmations = false;
        state.confirmations = action.payload.confirmations || [];
        state.confirmationsPagination =
          action.payload.pagination || state.confirmationsPagination;
        state.tabQueryKey.confirmations = action.payload.queryKey;
        state.tabLastFetchedAt.confirmations = Date.now();
      })
      .addCase(fetchConfirmationsThunk.rejected, (state, action) => {
        state.tabLoading.confirmations = false;
        state.tabRefreshing.confirmations = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
          state.error =
            action.error.message || "Failed to load payment confirmations.";
        }
      })
      .addCase(approveConfirmationThunk.pending, (state, action) => {
        state.pendingActionById[action.meta.arg] = "approve";
        state.error = null;
      })
      .addCase(approveConfirmationThunk.fulfilled, (state, action) => {
        delete state.pendingActionById[action.meta.arg];
        state.confirmations = state.confirmations.map((c) =>
          c.id === action.payload ? { ...c, status: "APPROVED" } : c
        );
      })
      .addCase(approveConfirmationThunk.rejected, (state, action) => {
        delete state.pendingActionById[action.meta.arg];
        state.error =
          action.error.message || "Failed to approve confirmation proof.";
      })
      .addCase(rejectConfirmationThunk.pending, (state, action) => {
        state.pendingActionById[action.meta.arg.id] = "reject";
        state.error = null;
      })
      .addCase(rejectConfirmationThunk.fulfilled, (state, action) => {
        delete state.pendingActionById[action.meta.arg.id];
        state.confirmations = state.confirmations.map((c) =>
          c.id === action.payload ? { ...c, status: "REJECTED" } : c
        );
      })
      .addCase(rejectConfirmationThunk.rejected, (state, action) => {
        delete state.pendingActionById[action.meta.arg.id];
        state.error =
          action.error.message || "Failed to reject confirmation proof.";
      })
      // Destinations
      .addCase(fetchDestinationsThunk.pending, (state, action) => {
        const silent = Boolean(action.meta.arg?.silent);
        if (state.destinations.length > 0) {
          if (!silent) {
            state.tabRefreshing.destinations = true;
            state.error = null;
          }
        } else if (!silent) {
          state.tabLoading.destinations = true;
          state.error = null;
        }
      })
      .addCase(fetchDestinationsThunk.fulfilled, (state, action) => {
        state.tabLoading.destinations = false;
        state.tabRefreshing.destinations = false;
        state.destinations = action.payload.destinations || [];
        if (action.payload.pagination) {
          state.destinationsPagination = action.payload.pagination;
        }
        state.tabQueryKey.destinations = action.payload.queryKey;
        state.tabLastFetchedAt.destinations = Date.now();
      })
      .addCase(fetchDestinationsThunk.rejected, (state, action) => {
        state.tabLoading.destinations = false;
        state.tabRefreshing.destinations = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
          state.error =
            action.error.message || "Failed to load company destinations.";
        }
      })
      .addCase(createDestinationThunk.pending, (state) => {
        state.savingDestination = true;
        state.error = null;
      })
      .addCase(createDestinationThunk.fulfilled, (state, action) => {
        state.savingDestination = false;
        if (action.payload?.destination) {
          state.destinations = [
            action.payload.destination,
            ...state.destinations,
          ];
        }
      })
      .addCase(createDestinationThunk.rejected, (state, action) => {
        state.savingDestination = false;
        state.error =
          action.error.message || "Failed to create company destination.";
      })
      .addCase(updateDestinationThunk.pending, (state) => {
        state.savingDestination = true;
        state.error = null;
      })
      .addCase(updateDestinationThunk.fulfilled, (state, action) => {
        state.savingDestination = false;
        const updated = action.payload?.destination;
        if (updated?.id) {
          state.destinations = state.destinations.map((d) =>
            d.id === updated.id ? updated : d
          );
        }
      })
      .addCase(updateDestinationThunk.rejected, (state, action) => {
        state.savingDestination = false;
        state.error =
          action.error.message || "Failed to update company destination.";
      })
      .addCase(toggleDestinationThunk.pending, (state, action) => {
        state.pendingActionById[action.meta.arg] = "toggle";
        state.error = null;
      })
      .addCase(toggleDestinationThunk.fulfilled, (state, action) => {
        delete state.pendingActionById[action.meta.arg];
        const updated = action.payload?.destination;
        if (updated?.id) {
          state.destinations = state.destinations.map((d) =>
            d.id === updated.id ? updated : d
          );
        }
      })
      .addCase(toggleDestinationThunk.rejected, (state, action) => {
        delete state.pendingActionById[action.meta.arg];
        state.error =
          action.error.message || "Failed to toggle destination status.";
      })
      .addCase(deleteDestinationThunk.pending, (state, action) => {
        state.pendingActionById[action.meta.arg] = "delete";
        state.error = null;
      })
      .addCase(deleteDestinationThunk.fulfilled, (state, action) => {
        delete state.pendingActionById[action.meta.arg];
        state.destinations = state.destinations.filter(
          (d) => d.id !== action.payload
        );
      })
      .addCase(deleteDestinationThunk.rejected, (state, action) => {
        delete state.pendingActionById[action.meta.arg];
        state.error = action.error.message || "Failed to delete destination.";
      })
      // Vendor Withdrawals
      .addCase(fetchVendorWithdrawalsThunk.pending, (state, action) => {
        const silent = Boolean(action.meta.arg?.silent);
        if (state.vendorWithdrawals.length > 0) {
          if (!silent) {
            state.tabRefreshing["vendor-withdrawals"] = true;
            state.error = null;
          }
        } else if (!silent) {
          state.tabLoading["vendor-withdrawals"] = true;
          state.error = null;
        }
      })
      .addCase(fetchVendorWithdrawalsThunk.fulfilled, (state, action) => {
        state.tabLoading["vendor-withdrawals"] = false;
        state.tabRefreshing["vendor-withdrawals"] = false;
        state.vendorWithdrawals = action.payload.withdrawals || [];
        state.vendorWithdrawalsStats = action.payload.stats || null;
        state.tabQueryKey["vendor-withdrawals"] = action.payload.queryKey;
        state.tabLastFetchedAt["vendor-withdrawals"] = Date.now();
      })
      .addCase(fetchVendorWithdrawalsThunk.rejected, (state, action) => {
        state.tabLoading["vendor-withdrawals"] = false;
        state.tabRefreshing["vendor-withdrawals"] = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
          state.error =
            action.error.message || "Failed to load vendor withdrawals.";
        }
      })
      .addCase(sendVendorWithdrawalPaymentThunk.pending, (state, action) => {
        state.pendingActionById[action.meta.arg.id] = "payout";
        state.error = null;
      })
      .addCase(sendVendorWithdrawalPaymentThunk.fulfilled, (state, action) => {
        delete state.pendingActionById[action.meta.arg.id];
        state.vendorWithdrawals = state.vendorWithdrawals.map((vw) =>
          vw.id === action.payload
            ? { ...vw, status: "PAYMENT_SENT_BY_ADMIN" }
            : vw
        );
      })
      .addCase(sendVendorWithdrawalPaymentThunk.rejected, (state, action) => {
        delete state.pendingActionById[action.meta.arg.id];
        state.error =
          action.error.message || "Failed to submit vendor withdrawal payout.";
      })
      .addCase(rejectVendorWithdrawalThunk.pending, (state, action) => {
        state.pendingActionById[action.meta.arg.id] = "reject";
        state.error = null;
      })
      .addCase(rejectVendorWithdrawalThunk.fulfilled, (state, action) => {
        delete state.pendingActionById[action.meta.arg.id];
        state.vendorWithdrawals = state.vendorWithdrawals.map((vw) =>
          vw.id === action.payload ? { ...vw, status: "REJECTED" } : vw
        );
      })
      .addCase(rejectVendorWithdrawalThunk.rejected, (state, action) => {
        delete state.pendingActionById[action.meta.arg.id];
        state.error =
          action.error.message || "Failed to reject vendor withdrawal.";
      })
      // Client Withdrawals
      .addCase(fetchClientWithdrawalsThunk.pending, (state, action) => {
        const silent = Boolean(action.meta.arg?.silent);
        if (state.clientWithdrawals.length > 0) {
          if (!silent) {
            state.tabRefreshing["client-withdrawals"] = true;
            state.error = null;
          }
        } else if (!silent) {
          state.tabLoading["client-withdrawals"] = true;
          state.error = null;
        }
      })
      .addCase(fetchClientWithdrawalsThunk.fulfilled, (state, action) => {
        state.tabLoading["client-withdrawals"] = false;
        state.tabRefreshing["client-withdrawals"] = false;
        state.clientWithdrawals = action.payload.withdrawals || [];
        state.clientWithdrawalsStats = action.payload.stats || null;
        state.tabQueryKey["client-withdrawals"] = action.payload.queryKey;
        state.tabLastFetchedAt["client-withdrawals"] = Date.now();
      })
      .addCase(fetchClientWithdrawalsThunk.rejected, (state, action) => {
        state.tabLoading["client-withdrawals"] = false;
        state.tabRefreshing["client-withdrawals"] = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
          state.error =
            action.error.message || "Failed to load client withdrawals.";
        }
      })
      .addCase(fetchClientWithdrawalDetailThunk.pending, (state, action) => {
        const silent =
          typeof action.meta.arg === "object" && Boolean(action.meta.arg?.silent);
        if (!silent) {
          state.detailLoading = true;
        }
      })
      .addCase(fetchClientWithdrawalDetailThunk.fulfilled, (state, action) => {
        state.detailLoading = false;
        state.selectedClientWithdrawal = action.payload;
      })
      .addCase(fetchClientWithdrawalDetailThunk.rejected, (state, action) => {
        state.detailLoading = false;
        const silent =
          typeof action.meta.arg === "object" && Boolean(action.meta.arg?.silent);
        if (!action.meta.aborted && !silent) {
          state.error =
            action.error.message || "Failed to load withdrawal details.";
        }
      })
      .addCase(sendClientWithdrawalPaymentThunk.pending, (state, action) => {
        state.pendingActionById[action.meta.arg.id] = "payout";
        state.error = null;
      })
      .addCase(sendClientWithdrawalPaymentThunk.fulfilled, (state, action) => {
        delete state.pendingActionById[action.meta.arg.id];
        state.clientWithdrawals = state.clientWithdrawals.map((cw) =>
          cw.id === action.payload
            ? { ...cw, status: "PAYMENT_SENT_BY_ADMIN" }
            : cw
        );
      })
      .addCase(sendClientWithdrawalPaymentThunk.rejected, (state, action) => {
        delete state.pendingActionById[action.meta.arg.id];
        state.error =
          action.error.message || "Failed to submit client withdrawal payout.";
      });
  },
});

export const { clearSelectedClientWithdrawal } = paymentsSlice.actions;
export default paymentsSlice.reducer;
