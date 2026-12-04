import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import type {
  ClientWithdrawalRecord,
  PaginationMeta,
  PaymentConfirmationRecord,
  PaymentDestinationRecord,
  TopUpRequestRecord,
  VendorWithdrawalRecord,
} from "@/types/api";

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
  loading: boolean;
  detailLoading: boolean;
  mutating: boolean;
  error: string | null;
}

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
  loading: false,
  detailLoading: false,
  mutating: false,
  error: null,
};

export const fetchTopUpsThunk = createAsyncThunk(
  "payments/fetchTopUps",
  async (params: { status?: string; page?: number; limit?: number; silent?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.status && params.status !== "all") qs.set("status", params.status);
    if (params.page) qs.set("page", String(params.page));
    if (params.limit) qs.set("limit", String(params.limit));
    return apiRequest<{ topUps: TopUpRequestRecord[]; pagination: PaginationMeta }>(
      `/admin/topups${qs.toString() ? `?${qs.toString()}` : ""}`
    );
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
    return apiRequest(`/admin/topups/${payload.id}/respond`, {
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
  }
);

export const fetchConfirmationsThunk = createAsyncThunk(
  "payments/fetchConfirmations",
  async (params: { status?: string; page?: number; limit?: number; silent?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.status && params.status !== "all") qs.set("status", params.status);
    if (params.page) qs.set("page", String(params.page));
    if (params.limit) qs.set("limit", String(params.limit));
    return apiRequest<{
      confirmations: PaymentConfirmationRecord[];
      pagination: PaginationMeta;
    }>(`/admin/payment-confirmations${qs.toString() ? `?${qs.toString()}` : ""}`);
  }
);

export const approveConfirmationThunk = createAsyncThunk(
  "payments/approveConfirmation",
  async (id: string) =>
    apiRequest(`/admin/payment-confirmations/${id}/approve`, { method: "POST" })
);

export const rejectConfirmationThunk = createAsyncThunk(
  "payments/rejectConfirmation",
  async (payload: { id: string; rejectionReason: string }) =>
    apiRequest(`/admin/payment-confirmations/${payload.id}/reject`, {
      method: "POST",
      body: { rejectionReason: payload.rejectionReason },
    })
);

export const fetchDestinationsThunk = createAsyncThunk(
  "payments/fetchDestinations",
  async (
    params: {
      type?: string;
      search?: string;
      isActive?: string;
      countryIso?: string;
      countryCode?: string;
      page?: number;
      limit?: number;
      silent?: boolean;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.type && params.type !== "all") qs.set("type", params.type);
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.isActive && params.isActive !== "all")
      qs.set("isActive", params.isActive);
    if (params.countryIso?.trim())
      qs.set("countryIso", params.countryIso.trim().toUpperCase());
    if (params.countryCode?.trim())
      qs.set("countryCode", params.countryCode.trim());
    qs.set("page", String(params.page || 1));
    qs.set("limit", String(params.limit || 25));
    return apiRequest<{
      destinations: PaymentDestinationRecord[];
      pagination?: PaginationMeta;
    }>(`/admin/payment-destinations?${qs.toString()}`);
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
  async (id: string) =>
    apiRequest(`/admin/payment-destinations/${id}`, { method: "DELETE" })
);

export const fetchVendorWithdrawalsThunk = createAsyncThunk(
  "payments/fetchVendorWithdrawals",
  async (params: { status?: string; search?: string; page?: number; silent?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.status && params.status !== "all") qs.set("status", params.status);
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.page) qs.set("page", String(params.page));
    return apiRequest<{
      withdrawals: VendorWithdrawalRecord[];
      stats: Record<string, number>;
    }>(`/admin/withdrawals${qs.toString() ? `?${qs.toString()}` : ""}`);
  }
);

export const sendVendorWithdrawalPaymentThunk = createAsyncThunk(
  "payments/sendVendorWithdrawal",
  async (payload: { id: string; formData: FormData }) =>
    apiRequest(`/admin/withdrawals/${payload.id}/send-payment`, {
      method: "POST",
      body: payload.formData,
      isFormData: true,
    })
);

export const rejectVendorWithdrawalThunk = createAsyncThunk(
  "payments/rejectVendorWithdrawal",
  async (payload: { id: string; rejectionReason?: string }) =>
    apiRequest(`/admin/withdrawals/${payload.id}/reject`, {
      method: "POST",
      body: { rejectionReason: payload.rejectionReason || "" },
    })
);

export const fetchClientWithdrawalsThunk = createAsyncThunk(
  "payments/fetchClientWithdrawals",
  async (params: { status?: string; search?: string; page?: number; silent?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.status && params.status !== "all") qs.set("status", params.status);
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.page) qs.set("page", String(params.page));
    return apiRequest<{
      withdrawals: ClientWithdrawalRecord[];
      stats: Record<string, number>;
    }>(`/admin/client-withdrawals${qs.toString() ? `?${qs.toString()}` : ""}`);
  }
);

export const fetchClientWithdrawalDetailThunk = createAsyncThunk(
  "payments/fetchClientWithdrawalDetail",
  async (payload: string | { id: string; silent?: boolean }) => {
    const id = typeof payload === "string" ? payload : payload.id;
    return apiRequest<ClientWithdrawalDetail>(`/admin/client-withdrawals/${id}`);
  }
);

export const sendClientWithdrawalPaymentThunk = createAsyncThunk(
  "payments/sendClientWithdrawal",
  async (payload: { id: string; formData: FormData }) =>
    apiRequest(`/admin/client-withdrawals/${payload.id}/send-payment`, {
      method: "POST",
      body: payload.formData,
      isFormData: true,
    })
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
      .addCase(fetchTopUpsThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchTopUpsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.topUps = action.payload.topUps || [];
        state.topUpsPagination = action.payload.pagination || state.topUpsPagination;
      })
      .addCase(fetchConfirmationsThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchConfirmationsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.confirmations = action.payload.confirmations || [];
        state.confirmationsPagination =
          action.payload.pagination || state.confirmationsPagination;
      })
      .addCase(fetchDestinationsThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchDestinationsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.destinations = action.payload.destinations || [];
        if (action.payload.pagination) {
          state.destinationsPagination = action.payload.pagination;
        }
      })
      .addCase(fetchVendorWithdrawalsThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchVendorWithdrawalsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.vendorWithdrawals = action.payload.withdrawals || [];
        state.vendorWithdrawalsStats = action.payload.stats || null;
      })
      .addCase(fetchClientWithdrawalsThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchClientWithdrawalsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.clientWithdrawals = action.payload.withdrawals || [];
        state.clientWithdrawalsStats = action.payload.stats || null;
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
        state.error = action.error.message || "Failed to load withdrawal details.";
      })
      .addCase(updateDestinationThunk.fulfilled, (state, action) => {
        const updated = action.payload.destination;
        if (updated?.id) {
          state.destinations = state.destinations.map((d) =>
            d.id === updated.id ? updated : d
          );
        }
      })
      .addMatcher(
        (action) =>
          [
            respondTopUpThunk.pending.type,
            approveConfirmationThunk.pending.type,
            rejectConfirmationThunk.pending.type,
            createDestinationThunk.pending.type,
            updateDestinationThunk.pending.type,
            toggleDestinationThunk.pending.type,
            deleteDestinationThunk.pending.type,
            sendVendorWithdrawalPaymentThunk.pending.type,
            rejectVendorWithdrawalThunk.pending.type,
            sendClientWithdrawalPaymentThunk.pending.type,
          ].includes(action.type),
        (state) => {
          state.mutating = true;
          state.error = null;
        }
      )
      .addMatcher(
        (action) =>
          [
            respondTopUpThunk.fulfilled.type,
            approveConfirmationThunk.fulfilled.type,
            rejectConfirmationThunk.fulfilled.type,
            createDestinationThunk.fulfilled.type,
            updateDestinationThunk.fulfilled.type,
            toggleDestinationThunk.fulfilled.type,
            deleteDestinationThunk.fulfilled.type,
            sendVendorWithdrawalPaymentThunk.fulfilled.type,
            rejectVendorWithdrawalThunk.fulfilled.type,
            sendClientWithdrawalPaymentThunk.fulfilled.type,
          ].includes(action.type),
        (state) => {
          state.mutating = false;
        }
      )
      .addMatcher(
        (action) => action.type.startsWith("payments/") && action.type.endsWith("/rejected"),
        (
          state,
          action: {
            error?: { message?: string };
            meta?: { arg?: unknown };
          }
        ) => {
          state.loading = false;
          state.detailLoading = false;
          state.mutating = false;
          const arg = action.meta?.arg;
          const silent =
            typeof arg === "object" &&
            arg !== null &&
            Boolean((arg as { silent?: boolean }).silent);
          if (!silent) {
            state.error = action.error?.message || "Payment operation failed.";
          }
        }
      );
  },
});

export const { clearSelectedClientWithdrawal } = paymentsSlice.actions;
export default paymentsSlice.reducer;
