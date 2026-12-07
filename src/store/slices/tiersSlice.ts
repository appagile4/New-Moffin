import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import {
  DEFAULT_STALE_TIME_MS,
  isCacheFresh,
  STATIC_STALE_TIME_MS,
} from "@/lib/queryCache";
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
  tiersLastFetchedAt: number | null;
  analyticsLastFetchedAt: number | null;
  loading: boolean;
  refreshing: boolean;
  savingTier: boolean;
  resettingMonthly: boolean;
  seedingCatalog: boolean;
  pendingTierIds: Record<string, boolean>;
  error: string | null;
}

const initialState: TiersState = {
  tiers: [],
  analytics: null,
  tiersLastFetchedAt: null,
  analyticsLastFetchedAt: null,
  loading: false,
  refreshing: false,
  savingTier: false,
  resettingMonthly: false,
  seedingCatalog: false,
  pendingTierIds: {},
  error: null,
};

export const fetchTiersThunk = createAsyncThunk<
  VendorTierRecord[],
  { silent?: boolean; force?: boolean } | void,
  { state: { tiers: TiersState } }
>(
  "tiers/fetchAll",
  async (_, { signal }) => {
    const res = await apiRequest<{ tiers: VendorTierRecord[] }>("/admin/tiers", {
      signal,
    });
    return res.tiers || [];
  },
  {
    condition: (arg, { getState }) => {
      if (arg?.force || arg?.silent) return true;
      const { tiers } = getState();
      if (tiers.loading || tiers.refreshing) return false;
      if (
        tiers.tiers.length > 0 &&
        isCacheFresh(tiers.tiersLastFetchedAt, STATIC_STALE_TIME_MS)
      ) {
        return false;
      }
      return true;
    },
  }
);

export const fetchTierAnalyticsThunk = createAsyncThunk<
  TiersState["analytics"],
  { silent?: boolean; force?: boolean } | void,
  { state: { tiers: TiersState } }
>(
  "tiers/fetchAnalytics",
  async (_, { signal }) => {
    const res = await apiRequest<{ analytics: TiersState["analytics"] }>(
      "/admin/tiers/analytics",
      { signal }
    );
    return res.analytics;
  },
  {
    condition: (arg, { getState }) => {
      if (arg?.force || arg?.silent) return true;
      const { tiers } = getState();
      if (
        tiers.analytics &&
        isCacheFresh(tiers.analyticsLastFetchedAt, DEFAULT_STALE_TIME_MS)
      ) {
        return false;
      }
      return true;
    },
  }
);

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
        const silent = Boolean(action.meta.arg?.silent);
        if (state.tiers.length > 0) {
          if (!silent) {
            state.refreshing = true;
            state.error = null;
          }
        } else if (!silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchTiersThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.refreshing = false;
        state.tiers = action.payload;
        state.tiersLastFetchedAt = Date.now();
      })
      .addCase(fetchTiersThunk.rejected, (state, action) => {
        state.loading = false;
        state.refreshing = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
          state.error = action.error.message || "Failed to load tiers.";
        }
      })
      .addCase(fetchTierAnalyticsThunk.fulfilled, (state, action) => {
        state.analytics = action.payload;
        state.analyticsLastFetchedAt = Date.now();
      })
      .addCase(createTierThunk.pending, (state) => {
        state.savingTier = true;
        state.error = null;
      })
      .addCase(createTierThunk.fulfilled, (state, action) => {
        state.savingTier = false;
        state.tiers = [...state.tiers, action.payload].sort(
          (a, b) => a.orderPriority - b.orderPriority
        );
        state.tiersLastFetchedAt = Date.now();
      })
      .addCase(createTierThunk.rejected, (state, action) => {
        state.savingTier = false;
        state.error = action.error.message || "Failed to create tier.";
      })
      .addCase(updateTierThunk.pending, (state) => {
        state.savingTier = true;
        state.error = null;
      })
      .addCase(updateTierThunk.fulfilled, (state, action) => {
        state.savingTier = false;
        state.tiers = state.tiers
          .map((t) => (t.id === action.payload.id ? action.payload : t))
          .sort((a, b) => a.orderPriority - b.orderPriority);
        state.tiersLastFetchedAt = Date.now();
      })
      .addCase(updateTierThunk.rejected, (state, action) => {
        state.savingTier = false;
        state.error = action.error.message || "Failed to update tier.";
      })
      .addCase(deleteTierThunk.pending, (state, action) => {
        state.pendingTierIds[action.meta.arg] = true;
        state.error = null;
      })
      .addCase(deleteTierThunk.fulfilled, (state, action) => {
        delete state.pendingTierIds[action.meta.arg];
        state.tiers = state.tiers.filter((t) => t.id !== action.payload);
        state.tiersLastFetchedAt = Date.now();
      })
      .addCase(deleteTierThunk.rejected, (state, action) => {
        delete state.pendingTierIds[action.meta.arg];
        state.error = action.error.message || "Failed to delete tier.";
      })
      .addCase(runMonthlyResetThunk.pending, (state) => {
        state.resettingMonthly = true;
        state.error = null;
      })
      .addCase(runMonthlyResetThunk.fulfilled, (state) => {
        state.resettingMonthly = false;
      })
      .addCase(runMonthlyResetThunk.rejected, (state, action) => {
        state.resettingMonthly = false;
        state.error = action.error.message || "Monthly reset failed.";
      })
      .addCase(seedCatalogDestinationsThunk.pending, (state) => {
        state.seedingCatalog = true;
        state.error = null;
      })
      .addCase(seedCatalogDestinationsThunk.fulfilled, (state) => {
        state.seedingCatalog = false;
      })
      .addCase(seedCatalogDestinationsThunk.rejected, (state, action) => {
        state.seedingCatalog = false;
        state.error = action.error.message || "Catalog seed failed.";
      });
  },
});

export default tiersSlice.reducer;
