import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import type { VendorTierRecord } from "@/types/api";

interface TiersState {
  tiers: VendorTierRecord[];
  analytics: {
    year?: number;
    month?: number;
    monthLabel?: string;
    totalMonthlyTopUp?: number;
    totalVendorsTracked?: number;
    tierDistribution?: Array<{
      tierName: string;
      vendorCount: number;
      totalTopUp: number;
    }>;
  } | null;
  loading: boolean;
  mutating: boolean;
  error: string | null;
}

const initialState: TiersState = {
  tiers: [],
  analytics: null,
  loading: false,
  mutating: false,
  error: null,
};

export const fetchTiersThunk = createAsyncThunk<
  VendorTierRecord[],
  { silent?: boolean } | void
>("tiers/fetchAll", async () => {
  const res = await apiRequest<{ tiers: VendorTierRecord[] }>("/admin/tiers");
  return res.tiers || [];
});

export const fetchTierAnalyticsThunk = createAsyncThunk<
  TiersState["analytics"],
  { silent?: boolean } | void
>("tiers/fetchAnalytics", async () => {
  const res = await apiRequest<{ analytics: TiersState["analytics"] }>(
    "/admin/tiers/analytics"
  );
  return res.analytics;
});

export const createTierThunk = createAsyncThunk(
  "tiers/create",
  async (payload: Partial<VendorTierRecord>) => {
    const res = await apiRequest<{ tier: VendorTierRecord }>("/admin/tiers", {
      method: "POST",
      body: payload,
    });
    return res.tier;
  }
);

export const updateTierThunk = createAsyncThunk(
  "tiers/update",
  async (payload: { id: string; data: Partial<VendorTierRecord> }) => {
    const res = await apiRequest<{ tier: VendorTierRecord }>(
      `/admin/tiers/${payload.id}`,
      {
        method: "PATCH",
        body: payload.data,
      }
    );
    return res.tier;
  }
);

export const deleteTierThunk = createAsyncThunk(
  "tiers/delete",
  async (id: string) => {
    await apiRequest(`/admin/tiers/${id}`, { method: "DELETE" });
    return id;
  }
);

export const runMonthlyResetThunk = createAsyncThunk(
  "tiers/runMonthlyReset",
  async () => apiRequest("/admin/tiers/run-monthly-reset", { method: "POST" })
);

export const seedCatalogDestinationsThunk = createAsyncThunk(
  "tiers/seedCatalog",
  async () =>
    apiRequest<{ deletedCount: number; insertedCount: number }>(
      "/admin/payment-destinations/seed-catalog",
      { method: "POST" }
    )
);

const tiersSlice = createSlice({
  name: "tiers",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchTiersThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchTiersThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.tiers = action.payload;
      })
      .addCase(fetchTiersThunk.rejected, (state, action) => {
        state.loading = false;
        if (!action.meta.arg?.silent) {
          state.error = action.error.message || "Failed to load tiers.";
        }
      })
      .addCase(fetchTierAnalyticsThunk.fulfilled, (state, action) => {
        state.analytics = action.payload;
      })
      .addCase(createTierThunk.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(createTierThunk.fulfilled, (state, action) => {
        state.mutating = false;
        state.tiers.push(action.payload);
      })
      .addCase(updateTierThunk.pending, (state) => {
        state.mutating = true;
        state.error = null;
      })
      .addCase(updateTierThunk.fulfilled, (state, action) => {
        state.mutating = false;
        state.tiers = state.tiers.map((t) =>
          t.id === action.payload.id ? action.payload : t
        );
      })
      .addCase(deleteTierThunk.fulfilled, (state, action) => {
        state.mutating = false;
        state.tiers = state.tiers.filter((t) => t.id !== action.payload);
      })
      .addCase(runMonthlyResetThunk.pending, (state) => {
        state.mutating = true;
      })
      .addCase(runMonthlyResetThunk.fulfilled, (state) => {
        state.mutating = false;
      })
      .addCase(seedCatalogDestinationsThunk.pending, (state) => {
        state.mutating = true;
      })
      .addCase(seedCatalogDestinationsThunk.fulfilled, (state) => {
        state.mutating = false;
      })
      .addMatcher(
        (action) => action.type.startsWith("tiers/") && action.type.endsWith("/rejected"),
        (state, action: { error?: { message?: string } }) => {
          state.loading = false;
          state.mutating = false;
          state.error = action.error?.message || "Tier operation failed.";
        }
      );
  },
});

export default tiersSlice.reducer;
