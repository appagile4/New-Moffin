import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import type {
  AuditLogRecord,
  PaginationMeta,
  ProfitAnalyticsResponse,
} from "@/types/api";

interface ReportsState {
  profits: ProfitAnalyticsResponse | null;
  auditLogs: AuditLogRecord[];
  auditPagination: PaginationMeta;
  loading: boolean;
  error: string | null;
}

const initialState: ReportsState = {
  profits: null,
  auditLogs: [],
  auditPagination: { page: 1, limit: 50, total: 0, totalPages: 1 },
  loading: false,
  error: null,
};

export const fetchProfitAnalyticsThunk = createAsyncThunk(
  "reports/fetchProfits",
  async (params: { status?: string; search?: string; page?: number; limit?: number; silent?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.status && params.status !== "all") qs.set("status", params.status);
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.page) qs.set("page", String(params.page));
    if (params.limit) qs.set("limit", String(params.limit));
    return apiRequest<ProfitAnalyticsResponse>(
      `/admin/profits${qs.toString() ? `?${qs.toString()}` : ""}`
    );
  }
);

export const fetchAuditLogsThunk = createAsyncThunk(
  "reports/fetchAuditLogs",
  async (params: { actorRole?: string; search?: string; page?: number; limit?: number; silent?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.actorRole && params.actorRole !== "all") {
      qs.set("actorRole", params.actorRole);
    }
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.page) qs.set("page", String(params.page));
    qs.set("limit", String(params.limit || 60));
    return apiRequest<{
      logs: AuditLogRecord[];
      count: number;
      pagination: PaginationMeta;
    }>(`/admin/audit-logs?${qs.toString()}`);
  }
);

const reportsSlice = createSlice({
  name: "reports",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchProfitAnalyticsThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchProfitAnalyticsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.profits = action.payload;
      })
      .addCase(fetchProfitAnalyticsThunk.rejected, (state, action) => {
        state.loading = false;
        if (!action.meta.arg?.silent) {
          state.error = action.error.message || "Failed to load profit analytics.";
        }
      })
      .addCase(fetchAuditLogsThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchAuditLogsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.auditLogs = action.payload.logs || [];
        if (action.payload.pagination) {
          state.auditPagination = action.payload.pagination;
        }
      })
      .addCase(fetchAuditLogsThunk.rejected, (state, action) => {
        state.loading = false;
        if (!action.meta.arg?.silent) {
          state.error = action.error.message || "Failed to load audit logs.";
        }
      });
  },
});

export default reportsSlice.reducer;
