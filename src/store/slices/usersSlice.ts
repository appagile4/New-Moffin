import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import {
  DEFAULT_STALE_TIME_MS,
  isCacheFresh,
  STATS_STALE_TIME_MS,
} from "@/lib/queryCache";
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
  statsLoading: boolean;
  statsLastFetchedAt: number | null;
  clients: ClientRecord[];
  selectedClientDetail: ClientDetailPayload | null;
  pagination: PaginationMeta;
  lastQueryKey: string | null;
  lastFetchedAt: number | null;
  loading: boolean;
  refreshing: boolean;
  detailLoading: boolean;
  pendingClientActions: Record<string, "status" | "verify">;
  error: string | null;
}

const initialState: UsersState = {
  stats: null,
  statsLoading: false,
  statsLastFetchedAt: null,
  clients: [],
  selectedClientDetail: null,
  pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
  lastQueryKey: null,
  lastFetchedAt: null,
  loading: false,
  refreshing: false,
  detailLoading: false,
  pendingClientActions: {},
  error: null,
};

const buildClientsQueryKey = (params: {
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}) =>
  `${params.status || "all"}|${(params.search || "").trim()}|${params.page || 1}|${params.limit || 15}`;

export const fetchClientStatsThunk = createAsyncThunk<
  ClientStats,
  { force?: boolean } | void,
  { state: { users: UsersState } }
>(
  "users/fetchStats",
  async (_, { signal }) =>
    apiRequest<ClientStats>("/admin/clients/stats", { signal }),
  {
    condition: (arg, { getState }) => {
      const { users } = getState();
      if (users.statsLoading) return false;
      if (arg?.force) return true;
      if (
        users.stats &&
        isCacheFresh(users.statsLastFetchedAt, STATS_STALE_TIME_MS)
      ) {
        return false;
      }
      return true;
    },
  }
);

export const fetchClientsThunk = createAsyncThunk<
  { clients: ClientRecord[]; pagination: PaginationMeta; queryKey: string },
  {
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
    silent?: boolean;
    force?: boolean;
  } | void,
  { state: { users: UsersState } }
>(
  "users/fetchList",
  async (params = {}, { signal }) => {
    const p = params ?? {};
    const qs = new URLSearchParams();
    if (p.status && p.status !== "all") qs.set("status", p.status);
    if (p.search?.trim()) qs.set("search", p.search.trim());
    if (p.page) qs.set("page", String(p.page));
    if (p.limit) qs.set("limit", String(p.limit));
    const query = qs.toString() ? `?${qs.toString()}` : "";
    const res = await apiRequest<{
      clients: ClientRecord[];
      pagination: PaginationMeta;
    }>(`/admin/clients${query}`, { signal });
    return { ...res, queryKey: buildClientsQueryKey(p) };
  },
  {
    condition: (params, { getState }) => {
      const p = params ?? {};
      if (p.force || p.silent) return true;
      const { users } = getState();
      const key = buildClientsQueryKey(p);
      if (
        users.clients.length > 0 &&
        users.lastQueryKey === key &&
        isCacheFresh(users.lastFetchedAt, DEFAULT_STALE_TIME_MS)
      ) {
        return false;
      }
      return true;
    },
  }
);

export const fetchClientDetailThunk = createAsyncThunk<
  ClientDetailPayload,
  string | { clientId: string; silent?: boolean }
>("users/fetchDetail", async (payload, { signal }) => {
  const clientId = typeof payload === "string" ? payload : payload.clientId;
  return apiRequest<ClientDetailPayload>(`/admin/clients/${clientId}`, {
    signal,
  });
});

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
      .addCase(fetchClientStatsThunk.pending, (state) => {
        state.statsLoading = true;
      })
      .addCase(fetchClientStatsThunk.fulfilled, (state, action) => {
        state.statsLoading = false;
        state.stats = action.payload;
        state.statsLastFetchedAt = Date.now();
      })
      .addCase(fetchClientStatsThunk.rejected, (state) => {
        state.statsLoading = false;
      })
      .addCase(fetchClientsThunk.pending, (state, action) => {
        const silent = Boolean(action.meta.arg?.silent);
        if (state.clients.length > 0) {
          if (!silent) {
            state.refreshing = true;
            state.error = null;
          }
        } else if (!silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchClientsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.refreshing = false;
        state.clients = action.payload.clients || [];
        state.pagination = action.payload.pagination || state.pagination;
        state.lastQueryKey = action.payload.queryKey;
        state.lastFetchedAt = Date.now();
      })
      .addCase(fetchClientsThunk.rejected, (state, action) => {
        state.loading = false;
        state.refreshing = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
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
        if (!action.meta.aborted && !silent) {
          state.error =
            action.error.message || "Failed to load client details.";
        }
      })
      .addCase(updateClientStatusThunk.pending, (state, action) => {
        const kind =
          action.meta.arg.isVerified !== undefined && !action.meta.arg.status
            ? "verify"
            : "status";
        state.pendingClientActions[action.meta.arg.clientId] = kind;
        state.error = null;
      })
      .addCase(updateClientStatusThunk.fulfilled, (state, action) => {
        const updated = action.payload;
        delete state.pendingClientActions[action.meta.arg.clientId];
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
        delete state.pendingClientActions[action.meta.arg.clientId];
        state.error =
          action.error.message || "Failed to update client status.";
      });
  },
});

export const { clearSelectedClient } = usersSlice.actions;
export default usersSlice.reducer;
