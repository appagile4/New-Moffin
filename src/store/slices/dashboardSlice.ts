import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import { DEFAULT_STALE_TIME_MS, isCacheFresh } from "@/lib/queryCache";
import type { DashboardSummary } from "@/types/api";

interface DashboardState {
  summary: DashboardSummary | null;
  loading: boolean;
  isRefreshing: boolean;
  error: string | null;
  lastUpdatedAt: string | null;
  lastFetchedAt: number | null;
}

const initialState: DashboardState = {
  summary: null,
  loading: false,
  isRefreshing: false,
  error: null,
  lastUpdatedAt: null,
  lastFetchedAt: null,
};

export const fetchDashboardSummaryThunk = createAsyncThunk<
  DashboardSummary,
  { silent?: boolean; force?: boolean } | void,
  { state: { dashboard: DashboardState } }
>(
  "dashboard/fetchSummary",
  async (_, { signal }) => {
    return apiRequest<DashboardSummary>("/admin/dashboard-summary", { signal });
  },
  {
    condition: (arg, { getState }) => {
      const { dashboard } = getState();
      if (dashboard.loading || dashboard.isRefreshing) return false;
      if (arg?.force || arg?.silent) return true;
      if (
        dashboard.summary &&
        isCacheFresh(dashboard.lastFetchedAt, DEFAULT_STALE_TIME_MS)
      ) {
        return false;
      }
      return true;
    },
  }
);

const dashboardSlice = createSlice({
  name: "dashboard",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchDashboardSummaryThunk.pending, (state, action) => {
        const silent = Boolean(action.meta.arg?.silent);
        if (state.summary) {
          if (!silent) {
            state.isRefreshing = true;
            state.error = null;
          }
        } else if (!silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchDashboardSummaryThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.isRefreshing = false;
        state.summary = action.payload;
        state.lastUpdatedAt = new Date().toISOString();
        state.lastFetchedAt = Date.now();
      })
      .addCase(fetchDashboardSummaryThunk.rejected, (state, action) => {
        state.loading = false;
        state.isRefreshing = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
          state.error =
            action.error.message || "Failed to load dashboard overview.";
        }
      });
  },
});

export default dashboardSlice.reducer;
