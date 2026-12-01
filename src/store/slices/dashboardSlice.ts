import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import type { DashboardSummary } from "@/types/api";

interface DashboardState {
  summary: DashboardSummary | null;
  loading: boolean;
  error: string | null;
  lastUpdatedAt: string | null;
}

const initialState: DashboardState = {
  summary: null,
  loading: false,
  error: null,
  lastUpdatedAt: null,
};

export const fetchDashboardSummaryThunk = createAsyncThunk<
  DashboardSummary,
  { silent?: boolean } | void
>("dashboard/fetchSummary", async () => {
  return apiRequest<DashboardSummary>("/admin/dashboard-summary");
});

const dashboardSlice = createSlice({
  name: "dashboard",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchDashboardSummaryThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchDashboardSummaryThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.summary = action.payload;
        state.lastUpdatedAt = new Date().toISOString();
      })
      .addCase(fetchDashboardSummaryThunk.rejected, (state, action) => {
        state.loading = false;
        if (!action.meta.arg?.silent) {
          state.error = action.error.message || "Failed to load dashboard overview.";
        }
      });
  },
});

export default dashboardSlice.reducer;
