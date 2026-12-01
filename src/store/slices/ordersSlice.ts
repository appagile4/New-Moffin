import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import type {
  ClientTransactionRecord,
  FcfsQueueRecord,
  PaginationMeta,
} from "@/types/api";

interface OrdersSummary {
  totalRequestedVolume: number;
  totalApprovedVolume: number;
  totalCommissionDistributed: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
}

interface OrdersState {
  transactions: ClientTransactionRecord[];
  summary: OrdersSummary | null;
  pagination: PaginationMeta;
  queue: FcfsQueueRecord[];
  loading: boolean;
  queueLoading: boolean;
  reordering: boolean;
  error: string | null;
}

const initialState: OrdersState = {
  transactions: [],
  summary: null,
  pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
  queue: [],
  loading: false,
  queueLoading: false,
  reordering: false,
  error: null,
};

export const fetchClientTransactionsThunk = createAsyncThunk(
  "orders/fetchTransactions",
  async (params: { status?: string; search?: string; page?: number; limit?: number; silent?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.status && params.status !== "all") qs.set("status", params.status);
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.page) qs.set("page", String(params.page));
    if (params.limit) qs.set("limit", String(params.limit));
    const query = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<{
      transactions: ClientTransactionRecord[];
      summary: OrdersSummary;
      pagination: PaginationMeta;
    }>(`/admin/clients/transactions${query}`);
  }
);

export const fetchFcfsQueueThunk = createAsyncThunk<
  FcfsQueueRecord[],
  { silent?: boolean } | void
>("orders/fetchFcfsQueue", async () => {
  const res = await apiRequest<{ queue?: FcfsQueueRecord[]; entries?: FcfsQueueRecord[] }>(
    "/admin/fcfs/vendors?limit=150"
  );
  return res.queue || res.entries || [];
});

export const reorderFcfsQueueThunk = createAsyncThunk(
  "orders/reorderQueue",
  async (payload: { vendorOrder: string[] }) => {
    return apiRequest("/admin/fcfs/reorder", {
      method: "PATCH",
      body: payload,
    });
  }
);

const ordersSlice = createSlice({
  name: "orders",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchClientTransactionsThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchClientTransactionsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.transactions = action.payload.transactions || [];
        state.summary = action.payload.summary || null;
        state.pagination = action.payload.pagination || state.pagination;
      })
      .addCase(fetchClientTransactionsThunk.rejected, (state, action) => {
        state.loading = false;
        if (!action.meta.arg?.silent) {
          state.error = action.error.message || "Failed to load client transactions.";
        }
      })
      .addCase(fetchFcfsQueueThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.queueLoading = true;
        }
      })
      .addCase(fetchFcfsQueueThunk.fulfilled, (state, action) => {
        state.queueLoading = false;
        state.queue = action.payload;
      })
      .addCase(fetchFcfsQueueThunk.rejected, (state, action) => {
        state.queueLoading = false;
        if (!action.meta.arg?.silent) {
          state.error = action.error.message || "Failed to load FCFS queue.";
        }
      })
      .addCase(reorderFcfsQueueThunk.pending, (state) => {
        state.reordering = true;
      })
      .addCase(reorderFcfsQueueThunk.fulfilled, (state) => {
        state.reordering = false;
      })
      .addCase(reorderFcfsQueueThunk.rejected, (state, action) => {
        state.reordering = false;
        state.error = action.error.message || "Failed to reorder queue.";
      });
  },
});

export default ordersSlice.reducer;
