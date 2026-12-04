import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import type {
  BroadcastAudienceType,
  BroadcastClientRecipientOption,
  BroadcastDetailPayload,
  BroadcastNotificationRecord,
  BroadcastStatsSummary,
  BroadcastType,
  BroadcastVendorRecipientOption,
  PaginationMeta,
} from "@/types/api";

interface AdminNotificationsState {
  broadcasts: BroadcastNotificationRecord[];
  stats: BroadcastStatsSummary;
  pagination: PaginationMeta;
  selectedDetail: BroadcastDetailPayload | null;
  recipientVendors: BroadcastVendorRecipientOption[];
  recipientClients: BroadcastClientRecipientOption[];
  loading: boolean;
  detailLoading: boolean;
  recipientsLoading: boolean;
  mutating: boolean;
  error: string | null;
}

const initialState: AdminNotificationsState = {
  broadcasts: [],
  stats: {
    totalBroadcasts: 0,
    scheduledCount: 0,
    totalRecipientsReached: 0,
    successfulDeliveries: 0,
    failedDeliveries: 0,
    totalReadCount: 0,
  },
  pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
  selectedDetail: null,
  recipientVendors: [],
  recipientClients: [],
  loading: false,
  detailLoading: false,
  recipientsLoading: false,
  mutating: false,
  error: null,
};

export interface CreateBroadcastPayload {
  title: string;
  message: string;
  imageUrl?: string | null;
  broadcastType: BroadcastType;
  audienceType: BroadcastAudienceType;
  targetVendorIds?: string[];
  targetClientIds?: string[];
  audienceFilters?: Record<string, unknown>;
  priority?: "low" | "default" | "high" | "critical";
  deepLinkScreen?: string | null;
  scheduledAt?: string | null;
  sendNow?: boolean;
}

export const fetchBroadcastsThunk = createAsyncThunk(
  "adminNotifications/fetchList",
  async (
    params: {
      page?: number;
      limit?: number;
      status?: string;
      type?: string;
      search?: string;
      silent?: boolean;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set("page", String(params.page));
    if (params.limit) qs.set("limit", String(params.limit));
    if (params.status && params.status !== "all") qs.set("status", params.status);
    if (params.type && params.type !== "all") qs.set("type", params.type);
    if (params.search?.trim()) qs.set("search", params.search.trim());
    const query = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<{
      broadcasts: BroadcastNotificationRecord[];
      stats: BroadcastStatsSummary;
      pagination: PaginationMeta;
    }>(`/admin/notifications/broadcasts${query}`);
  }
);

export const fetchBroadcastDetailThunk = createAsyncThunk(
  "adminNotifications/fetchDetail",
  async (payload: string | { broadcastId: string; silent?: boolean }) => {
    const broadcastId =
      typeof payload === "string" ? payload : payload.broadcastId;
    return apiRequest<BroadcastDetailPayload>(
      `/admin/notifications/broadcasts/${broadcastId}`
    );
  }
);

export const fetchBroadcastRecipientsThunk = createAsyncThunk(
  "adminNotifications/fetchRecipients",
  async (params: { role?: string; search?: string; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.role && params.role !== "all") qs.set("role", params.role);
    if (params.search?.trim()) qs.set("search", params.search.trim());
    if (params.limit) qs.set("limit", String(params.limit));
    const query = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<{
      vendors: BroadcastVendorRecipientOption[];
      clients: BroadcastClientRecipientOption[];
    }>(`/admin/notifications/recipients${query}`);
  }
);

export const createBroadcastThunk = createAsyncThunk(
  "adminNotifications/create",
  async (payload: CreateBroadcastPayload) => {
    return apiRequest<{
      broadcast: BroadcastNotificationRecord;
      message?: string;
    }>("/admin/notifications/broadcasts", {
      method: "POST",
      body: payload,
    });
  }
);

export const cancelBroadcastThunk = createAsyncThunk(
  "adminNotifications/cancel",
  async (broadcastId: string) => {
    return apiRequest<{ broadcast: BroadcastNotificationRecord }>(
      `/admin/notifications/broadcasts/${broadcastId}/cancel`,
      { method: "POST" }
    );
  }
);

export const retryBroadcastThunk = createAsyncThunk(
  "adminNotifications/retry",
  async (broadcastId: string) => {
    return apiRequest<{
      broadcast: BroadcastNotificationRecord;
      retriedCount: number;
      succeededCount: number;
      stillFailedCount: number;
    }>(`/admin/notifications/broadcasts/${broadcastId}/retry`, {
      method: "POST",
    });
  }
);

export const checkBroadcastReceiptsThunk = createAsyncThunk(
  "adminNotifications/checkReceipts",
  async () => {
    return apiRequest<{
      checkedCount: number;
      okCount: number;
      errorCount: number;
      deactivatedCount: number;
    }>("/admin/notifications/check-receipts", {
      method: "POST",
      body: {},
    });
  }
);

export const uploadBroadcastImageThunk = createAsyncThunk(
  "adminNotifications/uploadImage",
  async (file: File) => {
    const formData = new FormData();
    formData.append("image", file);
    return apiRequest<{ imageUrl: string; publicId: string }>(
      "/admin/notifications/upload-image",
      {
        method: "POST",
        body: formData,
        isFormData: true,
      }
    );
  }
);

const notificationsSlice = createSlice({
  name: "notifications",
  initialState,
  reducers: {
    clearSelectedBroadcastDetail(state) {
      state.selectedDetail = null;
    },
    clearNotificationError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchBroadcastsThunk.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchBroadcastsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.broadcasts = action.payload.broadcasts || [];
        state.stats = action.payload.stats || initialState.stats;
        state.pagination = action.payload.pagination || initialState.pagination;
      })
      .addCase(fetchBroadcastsThunk.rejected, (state, action) => {
        state.loading = false;
        if (!action.meta.arg?.silent) {
          state.error =
            action.error.message || "Failed to load broadcast notifications.";
        }
      })
      .addCase(fetchBroadcastDetailThunk.pending, (state, action) => {
        const silent =
          typeof action.meta.arg === "object" && Boolean(action.meta.arg?.silent);
        if (!silent) {
          state.detailLoading = true;
        }
      })
      .addCase(fetchBroadcastDetailThunk.fulfilled, (state, action) => {
        state.detailLoading = false;
        state.selectedDetail = action.payload;
      })
      .addCase(fetchBroadcastDetailThunk.rejected, (state, action) => {
        state.detailLoading = false;
        state.error =
          action.error.message || "Failed to load broadcast analytics detail.";
      })
      .addCase(fetchBroadcastRecipientsThunk.pending, (state) => {
        state.recipientsLoading = true;
      })
      .addCase(fetchBroadcastRecipientsThunk.fulfilled, (state, action) => {
        state.recipientsLoading = false;
        state.recipientVendors = action.payload.vendors || [];
        state.recipientClients = action.payload.clients || [];
      })
      .addCase(fetchBroadcastRecipientsThunk.rejected, (state) => {
        state.recipientsLoading = false;
      })
      .addMatcher(
        (action) =>
          [
            createBroadcastThunk.pending.type,
            cancelBroadcastThunk.pending.type,
            retryBroadcastThunk.pending.type,
            checkBroadcastReceiptsThunk.pending.type,
            uploadBroadcastImageThunk.pending.type,
          ].includes(action.type),
        (state) => {
          state.mutating = true;
          state.error = null;
        }
      )
      .addMatcher(
        (action) =>
          [
            createBroadcastThunk.fulfilled.type,
            cancelBroadcastThunk.fulfilled.type,
            retryBroadcastThunk.fulfilled.type,
            checkBroadcastReceiptsThunk.fulfilled.type,
            uploadBroadcastImageThunk.fulfilled.type,
          ].includes(action.type),
        (state) => {
          state.mutating = false;
        }
      )
      .addMatcher(
        (action) =>
          [
            createBroadcastThunk.rejected.type,
            cancelBroadcastThunk.rejected.type,
            retryBroadcastThunk.rejected.type,
            checkBroadcastReceiptsThunk.rejected.type,
            uploadBroadcastImageThunk.rejected.type,
          ].includes(action.type),
        (state, action: { error?: { message?: string } }) => {
          state.mutating = false;
          state.error = action.error?.message || "Broadcast operation failed.";
        }
      );
  },
});

export const { clearSelectedBroadcastDetail, clearNotificationError } =
  notificationsSlice.actions;

export default notificationsSlice.reducer;
