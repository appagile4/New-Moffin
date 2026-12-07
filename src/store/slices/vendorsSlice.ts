import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import { DEFAULT_STALE_TIME_MS, isCacheFresh } from "@/lib/queryCache";
import type { PaginationMeta, VendorRecord } from "@/types/api";

export type VendorActionKind =
  | "approve"
  | "reject"
  | "toggle"
  | "eligibility"
  | "commission";

interface VendorsState {
  vendors: VendorRecord[];
  selectedVendor: VendorRecord | null;
  pagination: PaginationMeta;
  lastQueryKey: string | null;
  lastFetchedAt: number | null;
  loading: boolean;
  refreshing: boolean;
  detailLoading: boolean;
  pendingVendorActions: Record<string, VendorActionKind>;
  pendingDocIds: Record<string, "approved" | "rejected">;
  error: string | null;
}

const initialState: VendorsState = {
  vendors: [],
  selectedVendor: null,
  pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
  lastQueryKey: null,
  lastFetchedAt: null,
  loading: false,
  refreshing: false,
  detailLoading: false,
  pendingVendorActions: {},
  pendingDocIds: {},
  error: null,
};

const buildVendorsQueryKey = (params: {
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}) =>
  `${params.status || "all"}|${(params.search || "").trim()}|${params.page || 1}|${params.limit || 15}`;

export const fetchVendorsThunk = createAsyncThunk<
  { vendors: VendorRecord[]; pagination: PaginationMeta; queryKey: string },
  {
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
    silent?: boolean;
    force?: boolean;
  } | void,
  { state: { vendors: VendorsState } }
>(
  "vendors/fetchList",
  async (params = {}, { signal }) => {
    const p = params ?? {};
    const qs = new URLSearchParams();
    if (p.status && p.status !== "all") qs.set("status", p.status);
    if (p.search?.trim()) qs.set("search", p.search.trim());
    if (p.page) qs.set("page", String(p.page));
    if (p.limit) qs.set("limit", String(p.limit));
    const query = qs.toString() ? `?${qs.toString()}` : "";
    const res = await apiRequest<{
      vendors: VendorRecord[];
      pagination: PaginationMeta;
    }>(`/admin/vendors${query}`, { signal });
    return { ...res, queryKey: buildVendorsQueryKey(p) };
  },
  {
    condition: (params, { getState }) => {
      const p = params ?? {};
      if (p.force || p.silent) return true;
      const { vendors } = getState();
      const key = buildVendorsQueryKey(p);
      if (
        vendors.vendors.length > 0 &&
        vendors.lastQueryKey === key &&
        isCacheFresh(vendors.lastFetchedAt, DEFAULT_STALE_TIME_MS)
      ) {
        return false;
      }
      return true;
    },
  }
);

export const fetchVendorDetailThunk = createAsyncThunk<
  VendorRecord,
  string | { vendorId: string; silent?: boolean }
>("vendors/fetchDetail", async (payload, { signal }) => {
  const vendorId = typeof payload === "string" ? payload : payload.vendorId;
  const res = await apiRequest<{ vendor: VendorRecord }>(
    `/admin/vendors/${vendorId}`,
    { signal }
  );
  return res.vendor;
});

export const approveVendorThunk = createAsyncThunk(
  "vendors/approve",
  async (vendorId: string) => {
    const res = await apiRequest<{ vendor: VendorRecord }>(
      `/admin/vendors/${vendorId}/approve`,
      { method: "PATCH" }
    );
    return res.vendor;
  }
);

export const rejectVendorThunk = createAsyncThunk(
  "vendors/reject",
  async (payload: { vendorId: string; rejectionReason: string }) => {
    const res = await apiRequest<{ vendor: VendorRecord }>(
      `/admin/vendors/${payload.vendorId}/reject`,
      { method: "PATCH", body: { rejectionReason: payload.rejectionReason } }
    );
    return res.vendor;
  }
);

export const toggleVendorActiveThunk = createAsyncThunk(
  "vendors/toggleActive",
  async (payload: { vendorId: string; activate: boolean }) => {
    const endpoint = payload.activate ? "activate" : "deactivate";
    const res = await apiRequest<{ vendor: VendorRecord }>(
      `/admin/vendors/${payload.vendorId}/${endpoint}`,
      { method: "PATCH" }
    );
    return res.vendor;
  }
);

export const toggleVendorWithdrawalEligibilityThunk = createAsyncThunk(
  "vendors/toggleWithdrawalEligibility",
  async (payload: { vendorId: string; eligible: boolean; reason?: string }) => {
    const res = await apiRequest<{ vendor: VendorRecord }>(
      `/admin/vendors/${payload.vendorId}/withdrawal-eligibility`,
      {
        method: "PATCH",
        body: {
          isWithdrawalEligible: payload.eligible,
          reason: payload.reason,
        },
      }
    );
    return res.vendor;
  }
);

export const reviewVendorDocumentThunk = createAsyncThunk(
  "vendors/reviewDoc",
  async (payload: {
    vendorId: string;
    documentId: string;
    status: "approved" | "rejected";
    notes?: string;
  }) => {
    await apiRequest<{ document: unknown }>(
      `/admin/vendors/${payload.vendorId}/documents/${payload.documentId}/review`,
      {
        method: "PATCH",
        body: { status: payload.status, notes: payload.notes || "" },
      }
    );
    return payload;
  }
);

export const setManualCommissionThunk = createAsyncThunk(
  "vendors/setManualCommission",
  async (payload: {
    vendorId: string;
    commissionRate: number;
    reason: string;
  }) => {
    await apiRequest(`/admin/vendors/${payload.vendorId}/manual-commission`, {
      method: "POST",
      body: {
        commissionRate: payload.commissionRate,
        reason: payload.reason,
      },
    });
    return payload;
  }
);

export const removeManualCommissionThunk = createAsyncThunk(
  "vendors/removeManualCommission",
  async (vendorId: string) => {
    await apiRequest(`/admin/vendors/${vendorId}/manual-commission`, {
      method: "DELETE",
    });
    return vendorId;
  }
);

const applyVendorPatch = (state: VendorsState, updated: VendorRecord) => {
  state.vendors = state.vendors.map((v) =>
    v.id === updated.id ? { ...v, ...updated } : v
  );
  if (state.selectedVendor?.id === updated.id) {
    state.selectedVendor = { ...state.selectedVendor, ...updated };
  }
};

const vendorsSlice = createSlice({
  name: "vendors",
  initialState,
  reducers: {
    clearSelectedVendor(state) {
      state.selectedVendor = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchVendorsThunk.pending, (state, action) => {
        const silent = Boolean(action.meta.arg?.silent);
        if (state.vendors.length > 0) {
          if (!silent) {
            state.refreshing = true;
            state.error = null;
          }
        } else if (!silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchVendorsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.refreshing = false;
        state.vendors = action.payload.vendors || [];
        state.pagination = action.payload.pagination || state.pagination;
        state.lastQueryKey = action.payload.queryKey;
        state.lastFetchedAt = Date.now();
      })
      .addCase(fetchVendorsThunk.rejected, (state, action) => {
        state.loading = false;
        state.refreshing = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
          state.error = action.error.message || "Failed to load vendors.";
        }
      })
      .addCase(fetchVendorDetailThunk.pending, (state, action) => {
        const silent =
          typeof action.meta.arg === "object" && Boolean(action.meta.arg?.silent);
        if (!silent) {
          state.detailLoading = true;
        }
      })
      .addCase(fetchVendorDetailThunk.fulfilled, (state, action) => {
        state.detailLoading = false;
        state.selectedVendor = action.payload;
      })
      .addCase(fetchVendorDetailThunk.rejected, (state, action) => {
        state.detailLoading = false;
        const silent =
          typeof action.meta.arg === "object" && Boolean(action.meta.arg?.silent);
        if (!action.meta.aborted && !silent) {
          state.error = action.error.message || "Failed to load vendor detail.";
        }
      })
      // Per-vendor pending actions
      .addCase(approveVendorThunk.pending, (state, action) => {
        state.pendingVendorActions[action.meta.arg] = "approve";
        state.error = null;
      })
      .addCase(approveVendorThunk.fulfilled, (state, action) => {
        delete state.pendingVendorActions[action.meta.arg];
        if (action.payload) applyVendorPatch(state, action.payload);
      })
      .addCase(approveVendorThunk.rejected, (state, action) => {
        delete state.pendingVendorActions[action.meta.arg];
        state.error = action.error.message || "Failed to approve vendor.";
      })
      .addCase(rejectVendorThunk.pending, (state, action) => {
        state.pendingVendorActions[action.meta.arg.vendorId] = "reject";
        state.error = null;
      })
      .addCase(rejectVendorThunk.fulfilled, (state, action) => {
        delete state.pendingVendorActions[action.meta.arg.vendorId];
        if (action.payload) applyVendorPatch(state, action.payload);
      })
      .addCase(rejectVendorThunk.rejected, (state, action) => {
        delete state.pendingVendorActions[action.meta.arg.vendorId];
        state.error = action.error.message || "Failed to reject vendor.";
      })
      .addCase(toggleVendorActiveThunk.pending, (state, action) => {
        state.pendingVendorActions[action.meta.arg.vendorId] = "toggle";
        state.error = null;
      })
      .addCase(toggleVendorActiveThunk.fulfilled, (state, action) => {
        delete state.pendingVendorActions[action.meta.arg.vendorId];
        if (action.payload) applyVendorPatch(state, action.payload);
      })
      .addCase(toggleVendorActiveThunk.rejected, (state, action) => {
        delete state.pendingVendorActions[action.meta.arg.vendorId];
        state.error = action.error.message || "Failed to update vendor status.";
      })
      .addCase(
        toggleVendorWithdrawalEligibilityThunk.pending,
        (state, action) => {
          state.pendingVendorActions[action.meta.arg.vendorId] = "eligibility";
          state.error = null;
        }
      )
      .addCase(
        toggleVendorWithdrawalEligibilityThunk.fulfilled,
        (state, action) => {
          delete state.pendingVendorActions[action.meta.arg.vendorId];
          if (action.payload) applyVendorPatch(state, action.payload);
        }
      )
      .addCase(
        toggleVendorWithdrawalEligibilityThunk.rejected,
        (state, action) => {
          delete state.pendingVendorActions[action.meta.arg.vendorId];
          state.error =
            action.error.message || "Failed to update withdrawal eligibility.";
        }
      )
      .addCase(reviewVendorDocumentThunk.pending, (state, action) => {
        state.pendingDocIds[action.meta.arg.documentId] = action.meta.arg.status;
        state.error = null;
      })
      .addCase(reviewVendorDocumentThunk.fulfilled, (state, action) => {
        const { vendorId, documentId, status } = action.meta.arg;
        delete state.pendingDocIds[documentId];
        if (state.selectedVendor?.id === vendorId && state.selectedVendor.documents) {
          state.selectedVendor.documents = state.selectedVendor.documents.map(
            (doc) => (doc.id === documentId ? { ...doc, status } : doc)
          );
        }
      })
      .addCase(reviewVendorDocumentThunk.rejected, (state, action) => {
        delete state.pendingDocIds[action.meta.arg.documentId];
        state.error = action.error.message || "Failed to review document.";
      })
      .addCase(setManualCommissionThunk.pending, (state, action) => {
        state.pendingVendorActions[action.meta.arg.vendorId] = "commission";
        state.error = null;
      })
      .addCase(setManualCommissionThunk.fulfilled, (state, action) => {
        const { vendorId, commissionRate, reason } = action.payload;
        delete state.pendingVendorActions[vendorId];
        const patch = {
          commissionMode: "MANUAL" as const,
          manualCommissionRate: commissionRate,
          manualCommissionReason: reason,
          effectiveCommissionRate: commissionRate,
        };
        state.vendors = state.vendors.map((v) =>
          v.id === vendorId ? { ...v, ...patch } : v
        );
        if (state.selectedVendor?.id === vendorId) {
          state.selectedVendor = { ...state.selectedVendor, ...patch };
        }
      })
      .addCase(setManualCommissionThunk.rejected, (state, action) => {
        delete state.pendingVendorActions[action.meta.arg.vendorId];
        state.error = action.error.message || "Failed to set commission rate.";
      })
      .addCase(removeManualCommissionThunk.pending, (state, action) => {
        state.pendingVendorActions[action.meta.arg] = "commission";
        state.error = null;
      })
      .addCase(removeManualCommissionThunk.fulfilled, (state, action) => {
        const vendorId = action.payload;
        delete state.pendingVendorActions[vendorId];
        const patch = {
          commissionMode: "AUTO" as const,
          manualCommissionRate: null,
          manualCommissionReason: null,
        };
        state.vendors = state.vendors.map((v) =>
          v.id === vendorId ? { ...v, ...patch } : v
        );
        if (state.selectedVendor?.id === vendorId) {
          state.selectedVendor = { ...state.selectedVendor, ...patch };
        }
      })
      .addCase(removeManualCommissionThunk.rejected, (state, action) => {
        delete state.pendingVendorActions[action.meta.arg];
        state.error = action.error.message || "Failed to reset commission.";
      });
  },
});

export const { clearSelectedVendor } = vendorsSlice.actions;
export default vendorsSlice.reducer;
