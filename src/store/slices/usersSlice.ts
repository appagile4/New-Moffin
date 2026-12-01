import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import type {
  ClientRecord,
  ClientStats,
  ClientTransactionRecord,
  PaginationMeta,
} from "@/types/api";

interface ClientDetailPayload {
  client: ClientRecord;
  financialSummary: {
    currentBalance: number;
    withdrawableBalance: number;
    totalRequestedAmount: number;
    totalTransactionsCount: number;
    totalApprovedAmount: number;
    totalApprovedCount: number;
    totalPendingAmount: number;
    totalPendingCount: number;
    totalRejectedAmount: number;
    totalRejectedCount: number;
    totalCommissionGenerated: number;
  };
  recentTransactions: ClientTransactionRecord[];
}

interface UsersState {
  stats: ClientStats | null;
  clients: ClientRecord[];
  selectedClientDetail: ClientDetailPayload | null;
  pagination: PaginationMeta;
  loading: boolean;
  detailLoading: boolean;
  mutating: boolean;
  error: string | null;
}

const initialState: UsersState = {
  stats: null,
  clients: [],
  selectedClientDetail: null,
  pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
  loading: false,
  detailLoading: false,
  mutating: false,
  error: null,
};

export const fetchClientStatsThunk = createAsyncThunk(
  "users/fetchStats",
  async () => apiRequest<ClientStats>("/admin/clients/stats")
);

export const fetchClientsThunk = createAsyncThunk(
  "users/fetchList",
  async (params: { status?: string; search?: string; page?: number; limit?: number; silent?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.status && params.status !== "all") qs.set("status", params.status);
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.page) qs.set("page", String(params.page));
    if (params.limit) qs.set("limit", String(params.limit));
    const query = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<{ clients: ClientRecord[]; pagination: PaginationMeta }>(
      `/admin/clients${query}`
    );
  }
);

export const fetchClientDetailThunk = createAsyncThunk(
  "users/fetchDetail",
  async (payload: string | { clientId: string; silent?: boolean }) => {
    const clientId = typeof payload === "string" ? payload : payload.clientId;
    return apiRequest<ClientDetailPayload>(`/admin/clients/${clientId}`);
  }
);

export const updateClientStatusThunk = createAsyncThunk(
  "users/updateStatus",
  async (payload: {
    clientId: string;
    status?: "active" | "inactive" | "blocked";
    isVerified?: boolean;
    reason?: string;
  }) => {
    const res = await apiRequest<{ client: ClientRecord }>(
      `/admin/clients/${payload.clientId}/status`,
      {
        method: "PATCH",
        body: {
          ...(payload.status ? { status: payload.status } : {}),
          ...(payload.isVerified !== undefined
            ? { isVerified: payload.isVerified }
            : {}),
          ...(payload.reason ? { reason: payload.reason } : {}),
        },
      }
    );
    return res.client;
  }
);

const usersSlice = createSlice({
  name: "users",
  initialState,
  reducers: {
    clearSelectedClient(state) {
      state.selectedClientDetail = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchClientStatsThunk.fulfilled, (state, action) => {
        state.stats = action.payload;
      })
      .addCase(fetchClientsThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchClientsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.clients = action.payload.clients || [];
        state.pagination = action.payload.pagination || state.pagination;
      })
      .addCase(fetchClientsThunk.rejected, (state, action) => {
        state.loading = false;
        if (!action.meta.arg?.silent) {
          state.error = action.error.message || "Failed to load clients.";
        }
      })
      .addCase(fetchClientDetailThunk.pending, (state, action) => {
        const silent =
          typeof action.meta.arg === "object" && Boolean(action.meta.arg?.silent);
        if (!silent) {
          state.detailLoading = true;
        }
      })
      .addCase(fetchClientDetailThunk.fulfilled, (state, action) => {
        state.detailLoading = false;
        state.selectedClientDetail = action.payload;
      })
      .addCase(fetchClientDetailThunk.rejected, (state, action) => {
        state.detailLoading = false;
        const silent =
          typeof action.meta.arg === "object" && Boolean(action.meta.arg?.silent);
        if (!silent) {
          state.error = action.error.message || "Failed to load client details.";
        }
      })
      .addCase(updateClientStatusThunk.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(updateClientStatusThunk.fulfilled, (state, action) => {
        state.mutating = false;
        const updated = action.payload;
        state.clients = state.clients.map((c) =>
          c.id === updated.id ? { ...c, ...updated } : c
        );
        if (state.selectedClientDetail?.client.id === updated.id) {
          state.selectedClientDetail.client = {
            ...state.selectedClientDetail.client,
            ...updated,
          };
        }
      })
      .addCase(updateClientStatusThunk.rejected, (state, action) => {
        state.mutating = false;
        state.error = action.error.message || "Failed to update client status.";
      });
  },
});

export const { clearSelectedClient } = usersSlice.actions;
export default usersSlice.reducer;
