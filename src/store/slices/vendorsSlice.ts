import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import type { PaginationMeta, VendorRecord } from "@/types/api";

interface VendorsState {
  vendors: VendorRecord[];
  selectedVendor: VendorRecord | null;
  pagination: PaginationMeta;
  loading: boolean;
  detailLoading: boolean;
  mutating: boolean;
  error: string | null;
}

const initialState: VendorsState = {
  vendors: [],
  selectedVendor: null,
  pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
  loading: false,
  detailLoading: false,
  mutating: false,
  error: null,
};

export const fetchVendorsThunk = createAsyncThunk(
  "vendors/fetchList",
  async (params: { status?: string; search?: string; page?: number; limit?: number; silent?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.status && params.status !== "all") qs.set("status", params.status);
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.page) qs.set("page", String(params.page));
    if (params.limit) qs.set("limit", String(params.limit));
    const query = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<{ vendors: VendorRecord[]; pagination: PaginationMeta }>(
      `/admin/vendors${query}`
    );
  }
);

export const fetchVendorDetailThunk = createAsyncThunk(
  "vendors/fetchDetail",
  async (payload: string | { vendorId: string; silent?: boolean }) => {
    const vendorId = typeof payload === "string" ? payload : payload.vendorId;
    const res = await apiRequest<{ vendor: VendorRecord }>(
      `/admin/vendors/${vendorId}`
    );
    return res.vendor;
  }
);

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
    return apiRequest<{ document: unknown }>(
      `/admin/vendors/${payload.vendorId}/documents/${payload.documentId}/review`,
      {
        method: "PATCH",
        body: { status: payload.status, notes: payload.notes || "" },
      }
    );
  }
);

export const setManualCommissionThunk = createAsyncThunk(
  "vendors/setManualCommission",
  async (payload: { vendorId: string; commissionRate: number; reason: string }) => {
    return apiRequest(`/admin/vendors/${payload.vendorId}/manual-commission`, {
      method: "POST",
      body: {
        commissionRate: payload.commissionRate,
        reason: payload.reason,
      },
    });
  }
);

export const removeManualCommissionThunk = createAsyncThunk(
  "vendors/removeManualCommission",
  async (vendorId: string) => {
    return apiRequest(`/admin/vendors/${vendorId}/manual-commission`, {
      method: "DELETE",
    });
  }
);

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
        if (!action.meta.arg?.silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchVendorsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.vendors = action.payload.vendors || [];
        state.pagination = action.payload.pagination || state.pagination;
      })
      .addCase(fetchVendorsThunk.rejected, (state, action) => {
        state.loading = false;
        if (!action.meta.arg?.silent) {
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
        if (!silent) {
          state.error = action.error.message || "Failed to load vendor detail.";
        }
      })
      .addMatcher(
        (action) =>
          [
            approveVendorThunk.pending.type,
            rejectVendorThunk.pending.type,
            toggleVendorActiveThunk.pending.type,
            toggleVendorWithdrawalEligibilityThunk.pending.type,
            reviewVendorDocumentThunk.pending.type,
            setManualCommissionThunk.pending.type,
            removeManualCommissionThunk.pending.type,
          ].includes(action.type),
        (state) => {
          state.mutating = true;
          state.error = null;
        }
      )
      .addMatcher(
        (action) =>
          [
            approveVendorThunk.fulfilled.type,
            rejectVendorThunk.fulfilled.type,
            toggleVendorActiveThunk.fulfilled.type,
            toggleVendorWithdrawalEligibilityThunk.fulfilled.type,
          ].includes(action.type),
        (state, action: { payload: VendorRecord }) => {
          state.mutating = false;
          const updated = action.payload;
          if (!updated) return;
          state.vendors = state.vendors.map((v) =>
            v.id === updated.id ? { ...v, ...updated } : v
          );
          if (state.selectedVendor?.id === updated.id) {
            state.selectedVendor = { ...state.selectedVendor, ...updated };
          }
        }
      )
      .addMatcher(
        (action) =>
          [
            reviewVendorDocumentThunk.fulfilled.type,
            setManualCommissionThunk.fulfilled.type,
            removeManualCommissionThunk.fulfilled.type,
          ].includes(action.type),
        (state) => {
          state.mutating = false;
        }
      )
      .addMatcher(
        (action) =>
          [
            approveVendorThunk.rejected.type,
            rejectVendorThunk.rejected.type,
            toggleVendorActiveThunk.rejected.type,
            toggleVendorWithdrawalEligibilityThunk.rejected.type,
            reviewVendorDocumentThunk.rejected.type,
            setManualCommissionThunk.rejected.type,
            removeManualCommissionThunk.rejected.type,
          ].includes(action.type),
        (state, action: { error?: { message?: string } }) => {
          state.mutating = false;
          state.error = action.error?.message || "Vendor action failed.";
        }
      );
  },
});

export const { clearSelectedVendor } = vendorsSlice.actions;
export default vendorsSlice.reducer;
