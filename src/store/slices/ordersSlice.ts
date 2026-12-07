import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import { DEFAULT_STALE_TIME_MS, isCacheFresh } from "@/lib/queryCache";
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
  lastQueryKey: string | null;
  lastFetchedAt: number | null;
  queue: FcfsQueueRecord[];
  queueLastFetchedAt: number | null;
  loading: boolean;
  refreshing: boolean;
  queueLoading: boolean;
  queueRefreshing: boolean;
  reordering: boolean;
  error: string | null;
}

const initialState: OrdersState = {
  transactions: [],
  summary: null,
  pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
  lastQueryKey: null,
  lastFetchedAt: null,
  queue: [],
  queueLastFetchedAt: null,
  loading: false,
  refreshing: false,
  queueLoading: false,
  queueRefreshing: false,
  reordering: false,
  error: null,
};

const buildTxQueryKey = (params: {
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}) =>
  `${params.status || "all"}|${(params.search || "").trim()}|${params.page || 1}|${params.limit || 15}`;

export const fetchClientTransactionsThunk = createAsyncThunk<
  {
    transactions: ClientTransactionRecord[];
    summary: OrdersSummary;
    pagination: PaginationMeta;
    queryKey: string;
  },
  {
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
    silent?: boolean;
    force?: boolean;
  } | void,
  { state: { orders: OrdersState } }
>(
  "orders/fetchTransactions",
  async (params = {}, { signal }) => {
    const p = params ?? {};
    const qs = new URLSearchParams();
    if (p.status && p.status !== "all") qs.set("status", p.status);
    if (p.search?.trim()) qs.set("search", p.search.trim());
    if (p.page) qs.set("page", String(p.page));
    if (p.limit) qs.set("limit", String(p.limit));
    const query = qs.toString() ? `?${qs.toString()}` : "";
    const res = await apiRequest<{
      transactions: ClientTransactionRecord[];
      summary: OrdersSummary;
      pagination: PaginationMeta;
    }>(`/admin/clients/transactions${query}`, { signal });
    return { ...res, queryKey: buildTxQueryKey(p) };
  },
  {
    condition: (params, { getState }) => {
      const p = params ?? {};
      if (p.force || p.silent) return true;
      const { orders } = getState();
      const key = buildTxQueryKey(p);
      if (
        orders.transactions.length > 0 &&
        orders.lastQueryKey === key &&
        isCacheFresh(orders.lastFetchedAt, DEFAULT_STALE_TIME_MS)
      ) {
        return false;
      }
      return true;
    },
  }
);

export const fetchFcfsQueueThunk = createAsyncThunk<
  FcfsQueueRecord[],
  { silent?: boolean; force?: boolean } | void,
  { state: { orders: OrdersState } }
>(
  "orders/fetchFcfsQueue",
  async (_, { signal }) => {
    const res = await apiRequest<{
      queue?: FcfsQueueRecord[];
      entries?: FcfsQueueRecord[];
    }>("/admin/fcfs/vendors?limit=150", { signal });
    return res.queue || res.entries || [];
  },
  {
    condition: (arg, { getState }) => {
      if (arg?.force || arg?.silent) return true;
      const { orders } = getState();
      if (orders.queueLoading || orders.queueRefreshing) return false;
      if (
        orders.queue.length > 0 &&
        isCacheFresh(orders.queueLastFetchedAt, DEFAULT_STALE_TIME_MS)
      ) {
        return false;
      }
      return true;
    },
  }
);

export const reorderFcfsQueueThunk = createAsyncThunk(
  "orders/reorderQueue",
  async (payload: {
    vendorOrder: string[];
    optimisticQueue?: FcfsQueueRecord[];
  }) => {
    await apiRequest("/admin/fcfs/reorder", {
      method: "PATCH",
      body: { vendorOrder: payload.vendorOrder },
    });
    return payload.optimisticQueue ?? null;
  }
);

const ordersSlice = createSlice({
  name: "orders",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchClientTransactionsThunk.pending, (state, action) => {
        const silent = Boolean(action.meta.arg?.silent);
        if (state.transactions.length > 0) {
          if (!silent) {
            state.refreshing = true;
            state.error = null;
          }
        } else if (!silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchClientTransactionsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.refreshing = false;
        state.transactions = action.payload.transactions || [];
        state.summary = action.payload.summary || null;
        state.pagination = action.payload.pagination || state.pagination;
        state.lastQueryKey = action.payload.queryKey;
        state.lastFetchedAt = Date.now();
      })
      .addCase(fetchClientTransactionsThunk.rejected, (state, action) => {
        state.loading = false;
        state.refreshing = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
          state.error =
            action.error.message || "Failed to load client transactions.";
        }
      })
      .addCase(fetchFcfsQueueThunk.pending, (state, action) => {
        const silent = Boolean(action.meta.arg?.silent);
        if (state.queue.length > 0) {
          if (!silent) state.queueRefreshing = true;
        } else if (!silent) {
          state.queueLoading = true;
        }
      })
      .addCase(fetchFcfsQueueThunk.fulfilled, (state, action) => {
        state.queueLoading = false;
        state.queueRefreshing = false;
        state.queue = action.payload;
        state.queueLastFetchedAt = Date.now();
      })
      .addCase(fetchFcfsQueueThunk.rejected, (state, action) => {
        state.queueLoading = false;
        state.queueRefreshing = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
          state.error = action.error.message || "Failed to load FCFS queue.";
        }
      })
      .addCase(reorderFcfsQueueThunk.pending, (state) => {
        state.reordering = true;
        state.error = null;
      })
      .addCase(reorderFcfsQueueThunk.fulfilled, (state, action) => {
        state.reordering = false;
        if (action.payload) {
          state.queue = action.payload.map((entry, idx) => ({
            ...entry,
            priorityPosition: idx + 1,
          }));
          state.queueLastFetchedAt = Date.now();
        }
      })
      .addCase(reorderFcfsQueueThunk.rejected, (state, action) => {
        state.reordering = false;
        state.error = action.error.message || "Failed to reorder queue.";
      });
  },
});

export default ordersSlice.reducer;
