import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiRequest } from "@/lib/apiClient";
import { DEFAULT_STALE_TIME_MS, isCacheFresh } from "@/lib/queryCache";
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
  lastQueryKey: string | null;
  lastFetchedAt: number | null;
  selectedDetail: BroadcastDetailPayload | null;
  recipientVendors: BroadcastVendorRecipientOption[];
  recipientClients: BroadcastClientRecipientOption[];
  recipientsQueryKey: string | null;
  recipientsLastFetchedAt: number | null;
  loading: boolean;
  refreshing: boolean;
  detailLoading: boolean;
  recipientsLoading: boolean;
  recipientsRefreshing: boolean;
  creatingBroadcast: boolean;
  checkingReceipts: boolean;
  uploadingImage: boolean;
  pendingBroadcastIds: Record<string, "cancel" | "retry">;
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
  lastQueryKey: null,
  lastFetchedAt: null,
  selectedDetail: null,
  recipientVendors: [],
  recipientClients: [],
  recipientsQueryKey: null,
  recipientsLastFetchedAt: null,
  loading: false,
  refreshing: false,
  detailLoading: false,
  recipientsLoading: false,
  recipientsRefreshing: false,
  creatingBroadcast: false,
  checkingReceipts: false,
  uploadingImage: false,
  pendingBroadcastIds: {},
  error: null,
};

const buildBroadcastQueryKey = (params: {
  page?: number;
  limit?: number;
  status?: string;
  type?: string;
  search?: string;
}) =>
  `${params.page || 1}|${params.limit || 12}|${params.status || "all"}|${params.type || "all"}|${(params.search || "").trim()}`;

const buildRecipientQueryKey = (params: {
  role?: string;
  search?: string;
  limit?: number;
}) => `${params.role || "all"}|${(params.search || "").trim()}|${params.limit || 40}`;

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

export const fetchBroadcastsThunk = createAsyncThunk<
  {
    broadcasts: BroadcastNotificationRecord[];
    stats: BroadcastStatsSummary;
    pagination: PaginationMeta;
    queryKey: string;
  },
  {
    page?: number;
    limit?: number;
    status?: string;
    type?: string;
    search?: string;
    silent?: boolean;
    force?: boolean;
  } | void,
  { state: { notifications: AdminNotificationsState } }
>(
  "adminNotifications/fetchList",
  async (params = {}, { signal }) => {
    const p = params ?? {};
    const qs = new URLSearchParams();
    if (p.page) qs.set("page", String(p.page));
    if (p.limit) qs.set("limit", String(p.limit));
    if (p.status && p.status !== "all") qs.set("status", p.status);
    if (p.type && p.type !== "all") qs.set("type", p.type);
    if (p.search?.trim()) qs.set("search", p.search.trim());
    const query = qs.toString() ? `?${qs.toString()}` : "";
    const res = await apiRequest<{
      broadcasts: BroadcastNotificationRecord[];
      stats: BroadcastStatsSummary;
      pagination: PaginationMeta;
    }>(`/admin/notifications/broadcasts${query}`, { signal });
    return { ...res, queryKey: buildBroadcastQueryKey(p) };
  },
  {
    condition: (params, { getState }) => {
      const p = params ?? {};
      if (p.force || p.silent) return true;
      const { notifications } = getState();
      const key = buildBroadcastQueryKey(p);
      if (
        notifications.lastFetchedAt !== null &&
        notifications.lastQueryKey === key &&
        isCacheFresh(notifications.lastFetchedAt, DEFAULT_STALE_TIME_MS)
      ) {
        return false;
      }
      return true;
    },
  }
);

export const fetchBroadcastDetailThunk = createAsyncThunk(
  "adminNotifications/fetchDetail",
  async (
    payload: string | { broadcastId: string; silent?: boolean },
    { signal }
  ) => {
    const broadcastId =
      typeof payload === "string" ? payload : payload.broadcastId;
    return apiRequest<BroadcastDetailPayload>(
      `/admin/notifications/broadcasts/${broadcastId}`,
      { signal }
    );
  }
);

export const fetchBroadcastRecipientsThunk = createAsyncThunk<
  {
    vendors: BroadcastVendorRecipientOption[];
    clients: BroadcastClientRecipientOption[];
    queryKey: string;
  },
  { role?: string; search?: string; limit?: number; force?: boolean } | void,
  { state: { notifications: AdminNotificationsState } }
>(
  "adminNotifications/fetchRecipients",
  async (params = {}, { signal }) => {
    const p = params ?? {};
    const qs = new URLSearchParams();
    if (p.role && p.role !== "all") qs.set("role", p.role);
    if (p.search?.trim()) qs.set("search", p.search.trim());
    if (p.limit) qs.set("limit", String(p.limit));
    const query = qs.toString() ? `?${qs.toString()}` : "";
    const res = await apiRequest<{
      vendors: BroadcastVendorRecipientOption[];
      clients: BroadcastClientRecipientOption[];
    }>(`/admin/notifications/recipients${query}`, { signal });
    return { ...res, queryKey: buildRecipientQueryKey(p) };
  },
  {
    condition: (params, { getState }) => {
      const p = params ?? {};
      if (p.force) return true;
      const { notifications } = getState();
      const key = buildRecipientQueryKey(p);
      if (
        notifications.recipientsLastFetchedAt !== null &&
        notifications.recipientsQueryKey === key &&
        isCacheFresh(
          notifications.recipientsLastFetchedAt,
          DEFAULT_STALE_TIME_MS
        )
      ) {
        return false;
      }
      return true;
    },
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
        const silent = Boolean(action.meta.arg?.silent);
        if (state.broadcasts.length > 0 || state.lastFetchedAt !== null) {
          if (!silent) {
            state.refreshing = true;
            state.error = null;
          }
        } else if (!silent) {
          state.loading = true;
          state.error = null;
        }
      })
      .addCase(fetchBroadcastsThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.refreshing = false;
        state.broadcasts = action.payload.broadcasts || [];
        state.stats = action.payload.stats || initialState.stats;
        state.pagination = action.payload.pagination || initialState.pagination;
        state.lastQueryKey = action.payload.queryKey;
        state.lastFetchedAt = Date.now();
      })
      .addCase(fetchBroadcastsThunk.rejected, (state, action) => {
        state.loading = false;
        state.refreshing = false;
        if (!action.meta.aborted && !action.meta.arg?.silent) {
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
        if (!action.meta.aborted) {
          state.error =
            action.error.message || "Failed to load broadcast analytics detail.";
        }
      })
      .addCase(fetchBroadcastRecipientsThunk.pending, (state) => {
        if (
          state.recipientVendors.length > 0 ||
          state.recipientClients.length > 0
        ) {
          state.recipientsRefreshing = true;
        } else {
          state.recipientsLoading = true;
        }
      })
      .addCase(fetchBroadcastRecipientsThunk.fulfilled, (state, action) => {
        state.recipientsLoading = false;
        state.recipientsRefreshing = false;
        state.recipientVendors = action.payload.vendors || [];
        state.recipientClients = action.payload.clients || [];
        state.recipientsQueryKey = action.payload.queryKey;
        state.recipientsLastFetchedAt = Date.now();
      })
      .addCase(fetchBroadcastRecipientsThunk.rejected, (state) => {
        state.recipientsLoading = false;
        state.recipientsRefreshing = false;
      })
      .addCase(createBroadcastThunk.pending, (state) => {
        state.creatingBroadcast = true;
        state.error = null;
      })
      .addCase(createBroadcastThunk.fulfilled, (state, action) => {
        state.creatingBroadcast = false;
        const created = action.payload.broadcast;
        if (created) {
          state.stats.totalBroadcasts += 1;
          if (created.status === "SCHEDULED") {
            state.stats.scheduledCount += 1;
          }
          if (state.pagination.page <= 1) {
            const nextLimit = state.pagination.limit || 12;
            state.broadcasts = [
              created,
              ...state.broadcasts.filter((b) => b.id !== created.id),
            ].slice(0, nextLimit);
          }
          state.pagination.total += 1;
          state.lastFetchedAt = Date.now();
        }
      })
      .addCase(createBroadcastThunk.rejected, (state, action) => {
        state.creatingBroadcast = false;
        state.error =
          action.error.message || "Failed to create broadcast notification.";
      })
      .addCase(cancelBroadcastThunk.pending, (state, action) => {
        state.pendingBroadcastIds[action.meta.arg] = "cancel";
        state.error = null;
      })
      .addCase(cancelBroadcastThunk.fulfilled, (state, action) => {
        delete state.pendingBroadcastIds[action.meta.arg];
        const updated = action.payload.broadcast;
        if (updated) {
          const existing = state.broadcasts.find((b) => b.id === updated.id);
          if (
            existing?.status === "SCHEDULED" &&
            updated.status !== "SCHEDULED"
          ) {
            state.stats.scheduledCount = Math.max(
              0,
              state.stats.scheduledCount - 1
            );
          }
          state.broadcasts = state.broadcasts.map((b) =>
            b.id === updated.id ? { ...b, ...updated } : b
          );
          if (state.selectedDetail?.broadcast?.id === updated.id) {
            state.selectedDetail = {
              ...state.selectedDetail,
              broadcast: { ...state.selectedDetail.broadcast, ...updated },
            };
          }
          state.lastFetchedAt = Date.now();
        }
      })
      .addCase(cancelBroadcastThunk.rejected, (state, action) => {
        delete state.pendingBroadcastIds[action.meta.arg];
        state.error =
          action.error.message || "Failed to cancel scheduled broadcast.";
      })
      .addCase(retryBroadcastThunk.pending, (state, action) => {
        state.pendingBroadcastIds[action.meta.arg] = "retry";
        state.error = null;
      })
      .addCase(retryBroadcastThunk.fulfilled, (state, action) => {
        delete state.pendingBroadcastIds[action.meta.arg];
        const updated = action.payload.broadcast;
        if (updated) {
          state.broadcasts = state.broadcasts.map((b) =>
            b.id === updated.id ? { ...b, ...updated } : b
          );
          if (state.selectedDetail?.broadcast?.id === updated.id) {
            state.selectedDetail = {
              ...state.selectedDetail,
              broadcast: { ...state.selectedDetail.broadcast, ...updated },
            };
          }
          state.lastFetchedAt = Date.now();
        }
        if (action.payload.succeededCount > 0) {
          state.stats.successfulDeliveries += action.payload.succeededCount;
          state.stats.failedDeliveries = Math.max(
            0,
            state.stats.failedDeliveries - action.payload.succeededCount
          );
        }
      })
      .addCase(retryBroadcastThunk.rejected, (state, action) => {
        delete state.pendingBroadcastIds[action.meta.arg];
        state.error =
          action.error.message || "Failed to retry failed broadcast pushes.";
      })
      .addCase(checkBroadcastReceiptsThunk.pending, (state) => {
        state.checkingReceipts = true;
        state.error = null;
      })
      .addCase(checkBroadcastReceiptsThunk.fulfilled, (state) => {
        state.checkingReceipts = false;
      })
      .addCase(checkBroadcastReceiptsThunk.rejected, (state, action) => {
        state.checkingReceipts = false;
        state.error =
          action.error.message || "Failed to sync push delivery receipts.";
      })
      .addCase(uploadBroadcastImageThunk.pending, (state) => {
        state.uploadingImage = true;
        state.error = null;
      })
      .addCase(uploadBroadcastImageThunk.fulfilled, (state) => {
        state.uploadingImage = false;
      })
      .addCase(uploadBroadcastImageThunk.rejected, (state, action) => {
        state.uploadingImage = false;
        state.error = action.error.message || "Failed to upload banner image.";
      });
  },
});

export const { clearSelectedBroadcastDetail, clearNotificationError } =
  notificationsSlice.actions;

export default notificationsSlice.reducer;
