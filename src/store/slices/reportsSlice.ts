import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import { DEFAULT_STALE_TIME_MS, isCacheFresh } from "@/lib/queryCache";
import type {
  AuditLogRecord,
  PaginationMeta,
  ProfitAnalyticsResponse,
} from "@/types/api";

interface ReportsState {
  profits: ProfitAnalyticsResponse | null;
  profitsQueryKey: string | null;
  profitsLastFetchedAt: number | null;
  profitsLoading: boolean;
  profitsRefreshing: boolean;
  auditLogs: AuditLogRecord[];
  auditPagination: PaginationMeta;
  auditQueryKey: string | null;
  auditLastFetchedAt: number | null;
  auditLoading: boolean;
  auditRefreshing: boolean;
  error: string | null;
}

const initialState: ReportsState = {
  profits: null,
  profitsQueryKey: null,
  profitsLastFetchedAt: null,
  profitsLoading: false,
  profitsRefreshing: false,
  auditLogs: [],
  auditPagination: { page: 1, limit: 50, total: 0, totalPages: 1 },
  auditQueryKey: null,
  auditLastFetchedAt: null,
  auditLoading: false,
  auditRefreshing: false,
  error: null,
};

const buildProfitsQueryKey = (params: {
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}) =>
  `${params.status || "all"}|${(params.search || "").trim()}|${params.page || 1}|${params.limit || 20}`;

const buildAuditQueryKey = (params: {
  actorRole?: string;
  search?: string;
  page?: number;
  limit?: number;
}) =>
  `${params.actorRole || "all"}|${(params.search || "").trim()}|${params.page || 1}|${params.limit || 60}`;

export const fetchProfitAnalyticsThunk = createAsyncThunk<
  ProfitAnalyticsResponse & { queryKey: string },
  {
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
    silent?: boolean;
    force?: boolean;
  } | void,
  { state: { reports: ReportsState } }
>(
  "reports/fetchProfits",
  async (params = {}, { signal }) => {
    const p = params ?? {};
    const qs = new URLSearchParams();
    if (p.status && p.status !== "all") qs.set("status", p.status);
    if (p.search?.trim()) qs.set("search", p.search.trim());
    if (p.page) qs.set("page", String(p.page));
    if (p.limit) qs.set("limit", String(p.limit));
    const res = await apiRequest<ProfitAnalyticsResponse>(
      `/admin/profits${qs.toString() ? `?${qs.toString()}` : ""}`,
      { signal }
    );
    return { ...res, queryKey: buildProfitsQueryKey(p) };
  },
  {
    condition: (params, { getState }) => {
      const p = params ?? {};
      if (p.force || p.silent) return true;
      const { reports } = getState();
      const key = buildProfitsQueryKey(p);
      if (
        reports.profits &&
        reports.profitsQueryKey === key &&
        isCacheFresh(reports.profitsLastFetchedAt, DEFAULT_STALE_TIME_MS)
      ) {
        return false;
      }
      return true;
    },
  }
);

export const fetchAuditLogsThunk = createAsyncThunk<
  {
    logs: AuditLogRecord[];
    count: number;
    pagination: PaginationMeta;
    queryKey: string;
  },
  {
    actorRole?: string;
    search?: string;
    page?: number;
    limit?: number;
    silent?: boolean;
    force?: boolean;
  } | void,
  { state: { reports: ReportsState } }
>(
  "reports/fetchAuditLogs",
  async (params = {}, { signal }) => {
    const p = params ?? {};
    const qs = new URLSearchParams();
    if (p.actorRole && p.actorRole !== "all") {
      qs.set("actorRole", p.actorRole);
    }
    if (p.search?.trim()) qs.set("search", p.search.trim());
    if (p.page) qs.set("page", String(p.page));
    qs.set("limit", String(p.limit || 60));
    const res = await apiRequest<{
      logs: AuditLogRecord[];
      count: number;
      pagination: PaginationMeta;
    }>(`/admin/audit-logs?${qs.toString()}`, { signal });
    return { ...res, queryKey: buildAuditQueryKey(p) };
  },
  {
    condition: (params, { getState }) => {
      const p = params ?? {};
      if (p.force || p.silent) return true;
      const { reports } = getState();
      const key = buildAuditQueryKey(p);
      if (
        reports.auditLogs.length > 0 &&
        reports.auditQueryKey === key &&
        isCacheFresh(reports.auditLastFetchedAt, DEFAULT_STALE_TIME_MS)
      ) {
        return false;
      }
      return true;
    },
  }
);

const reportsSlice = createSlice({
  name: "reports",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchProfitAnalyticsThunk.pending, (state, action) => {
        const silent = Boolean(action.meta.arg?.silent);
        if (state.profits) {
          if (!silent) {
            state.profitsRefreshing = true;
            state.error = null;
          }
        } else if (!silent) {
          state.profitsLoading = true;
          state.error = null;
        }
      })
      .addCase(fetchProfitAnalyticsThunk.fulfilled, (state, action) => {
        state.profitsLoading = false;
        state.profitsRefreshing = false;
        const { queryKey, ...payload } = action.payload;
        state.profits = payload;
        state.profitsQueryKey = queryKey;
        state.profitsLastFetchedAt = Date.now();
      })
      .addCase(fetchProfitAnalyticsThunk.rejected, (state, action) => {
        state.profitsLoading = false;
        state.profitsRefreshing = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
          state.error =
            action.error.message || "Failed to load profit analytics.";
        }
      })
      .addCase(fetchAuditLogsThunk.pending, (state, action) => {
        const silent = Boolean(action.meta.arg?.silent);
        if (state.auditLogs.length > 0) {
          if (!silent) {
            state.auditRefreshing = true;
            state.error = null;
          }
        } else if (!silent) {
          state.auditLoading = true;
          state.error = null;
        }
      })
      .addCase(fetchAuditLogsThunk.fulfilled, (state, action) => {
        state.auditLoading = false;
        state.auditRefreshing = false;
        state.auditLogs = action.payload.logs || [];
        if (action.payload.pagination) {
          state.auditPagination = action.payload.pagination;
        }
        state.auditQueryKey = action.payload.queryKey;
        state.auditLastFetchedAt = Date.now();
      })
      .addCase(fetchAuditLogsThunk.rejected, (state, action) => {
        state.auditLoading = false;
        state.auditRefreshing = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
          state.error = action.error.message || "Failed to load audit logs.";
        }
      });
  },
});

export default reportsSlice.reducer;
