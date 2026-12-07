import {
  createAsyncThunk,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";
import type { DevicePushToken } from "expo-notifications/build/Tokens.types";
import {
  deleteNotificationApi,
  fetchNotificationsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
} from "@/services/notificationsApi";
import {
  disableNotificationsForDeviceAsync,
  enableNotificationsForDeviceAsync,
  getNotificationEnabledPrefAsync,
  getNotificationPermissionStateAsync,
  syncDevicePushTokenWithBackendAsync,
} from "@/services/pushNotifications";
import type {
  AppNotificationItem,
  NotificationCategory,
  PushPermissionState,
  RealVendorRoute,
} from "@/types/notifications";

export interface NotificationsState {
  items: AppNotificationItem[];
  unreadCount: number;
  activeDevicesCount: number;
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  permissionState: PushPermissionState;
  canAskAgain: boolean;
  expoPushToken: string | null;
  statusNote: string | null;
  notificationsEnabled: boolean;
  isTogglingNotifications: boolean;
  isLoadingInbox: boolean;
  isLoadingMoreInbox: boolean;
  isRegistering: boolean;
  pendingRoute: RealVendorRoute | null;
  error: string | null;
}

const initialState: NotificationsState = {
  items: [],
  unreadCount: 0,
  activeDevicesCount: 0,
  pagination: { total: 0, page: 1, limit: 25, totalPages: 1 },
  permissionState: "undetermined",
  canAskAgain: true,
  expoPushToken: null,
  statusNote: null,
  notificationsEnabled: true,
  isTogglingNotifications: false,
  isLoadingInbox: false,
  isLoadingMoreInbox: false,
  isRegistering: false,
  pendingRoute: null,
  error: null,
};

export const syncPushRegistrationThunk = createAsyncThunk<
  {
    token: string | null;
    permissionState: PushPermissionState;
    canAskAgain: boolean;
    reason?: string;
  },
  {
    authToken: string;
    userId: string;
    allowPrompt?: boolean;
    forcePrompt?: boolean;
    forceReRegister?: boolean;
    devicePushToken?: DevicePushToken;
  }
>(
  "notifications/syncRegistration",
  async ({
    authToken,
    userId,
    allowPrompt = true,
    forcePrompt = false,
    forceReRegister = false,
    devicePushToken,
  }) => {
    return syncDevicePushTokenWithBackendAsync({
      authToken,
      userId,
      allowPrompt,
      forcePrompt,
      forceReRegister,
      devicePushToken,
    });
  }
);

export const refreshPermissionStateThunk = createAsyncThunk<PushPermissionState>(
  "notifications/refreshPermission",
  async () => getNotificationPermissionStateAsync()
);

export const hydrateNotificationsPrefThunk = createAsyncThunk<{
  notificationsEnabled: boolean;
  permissionState: PushPermissionState;
}>("notifications/hydratePref", async () => {
  const [notificationsEnabled, permissionState] = await Promise.all([
    getNotificationEnabledPrefAsync(),
    getNotificationPermissionStateAsync(),
  ]);
  return { notificationsEnabled, permissionState };
});

export const setNotificationsEnabledThunk = createAsyncThunk<
  {
    notificationsEnabled: boolean;
    permissionState: PushPermissionState;
    token: string | null;
    canAskAgain: boolean;
    reason?: string;
  },
  {
    enabled: boolean;
    authToken: string | null;
    userId: string | null;
  }
>(
  "notifications/setEnabled",
  async ({ enabled, authToken, userId }) => {
    if (!enabled) {
      const res = await disableNotificationsForDeviceAsync(authToken);
      return {
        notificationsEnabled: false,
        permissionState: res.permissionState,
        token: null,
        canAskAgain: true,
        reason: "Notifications are turned off in App Settings.",
      };
    }

    const res = await enableNotificationsForDeviceAsync({ authToken, userId });
    return {
      notificationsEnabled: true,
      permissionState: res.permissionState,
      token: res.syncResult?.token ?? null,
      canAskAgain: res.syncResult?.canAskAgain ?? true,
      reason: res.syncResult?.reason,
    };
  }
);

export const fetchNotificationsInboxThunk = createAsyncThunk(
  "notifications/fetchInbox",
  async (
    {
      token,
      category,
      unreadOnly,
      page = 1,
      limit = 25,
      append = false,
    }: {
      token: string;
      category?: NotificationCategory | "all";
      unreadOnly?: boolean;
      page?: number;
      limit?: number;
      append?: boolean;
    },
    { rejectWithValue }
  ) => {
    try {
      const data = await fetchNotificationsApi(token, {
        page,
        limit,
        category,
        unreadOnly,
      });
      return { ...data, append };
    } catch (error) {
      return rejectWithValue(
        error instanceof Error ? error.message : "Failed to load notifications."
      );
    }
  }
);

export const markNotificationReadThunk = createAsyncThunk(
  "notifications/markOneRead",
  async (
    { token, notificationId }: { token: string; notificationId: string },
    { rejectWithValue }
  ) => {
    try {
      return await markNotificationReadApi(token, notificationId);
    } catch (error) {
      return rejectWithValue(
        error instanceof Error ? error.message : "Failed updating notification."
      );
    }
  }
);

export const markAllNotificationsReadThunk = createAsyncThunk(
  "notifications/markAllRead",
  async (token: string, { rejectWithValue }) => {
    try {
      return await markAllNotificationsReadApi(token);
    } catch (error) {
      return rejectWithValue(
        error instanceof Error
          ? error.message
          : "Failed marking notifications as read."
      );
    }
  }
);

export const deleteNotificationThunk = createAsyncThunk(
  "notifications/deleteOne",
  async (
    { token, notificationId }: { token: string; notificationId: string },
    { rejectWithValue }
  ) => {
    try {
      return await deleteNotificationApi(token, notificationId);
    } catch (error) {
      return rejectWithValue(
        error instanceof Error ? error.message : "Failed deleting notification."
      );
    }
  }
);

const notificationsSlice = createSlice({
  name: "notifications",
  initialState,
  reducers: {
    prependRealtimeNotification: (
      state,
      action: PayloadAction<AppNotificationItem>
    ) => {
      const exists = state.items.some((i) => i.id === action.payload.id);
      if (!exists) {
        state.items = [action.payload, ...state.items].slice(0, 60);
        if (!action.payload.isRead) {
          state.unreadCount += 1;
        }
        state.pagination.total = Math.max(
          state.items.length,
          state.pagination.total + 1
        );
      }
    },
    setUnreadCountFromRealtime: (state, action: PayloadAction<number>) => {
      state.unreadCount = Math.max(0, action.payload);
    },
    setPendingNotificationRoute: (
      state,
      action: PayloadAction<RealVendorRoute | null>
    ) => {
      state.pendingRoute = action.payload;
    },
    clearNotificationError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(syncPushRegistrationThunk.pending, (state) => {
        state.isRegistering = true;
      })
      .addCase(syncPushRegistrationThunk.fulfilled, (state, action) => {
        state.isRegistering = false;
        state.permissionState = action.payload.permissionState;
        state.canAskAgain = action.payload.canAskAgain;
        if (action.payload.token) {
          state.expoPushToken = action.payload.token;
          state.statusNote = null;
        } else if (action.payload.reason) {
          state.statusNote = action.payload.reason;
        }
      })
      .addCase(syncPushRegistrationThunk.rejected, (state) => {
        state.isRegistering = false;
      })
      .addCase(refreshPermissionStateThunk.fulfilled, (state, action) => {
        state.permissionState = action.payload;
      })
      .addCase(hydrateNotificationsPrefThunk.fulfilled, (state, action) => {
        state.notificationsEnabled = action.payload.notificationsEnabled;
        state.permissionState = action.payload.permissionState;
        if (!action.payload.notificationsEnabled) {
          state.expoPushToken = null;
          state.statusNote = "Notifications are turned off in App Settings.";
        }
      })
      .addCase(setNotificationsEnabledThunk.pending, (state, action) => {
        state.isTogglingNotifications = true;
        state.notificationsEnabled = action.meta.arg.enabled;
      })
      .addCase(setNotificationsEnabledThunk.fulfilled, (state, action) => {
        state.isTogglingNotifications = false;
        state.notificationsEnabled = action.payload.notificationsEnabled;
        state.permissionState = action.payload.permissionState;
        state.canAskAgain = action.payload.canAskAgain;
        state.expoPushToken = action.payload.token;
        state.statusNote = action.payload.reason ?? null;
      })
      .addCase(setNotificationsEnabledThunk.rejected, (state) => {
        state.isTogglingNotifications = false;
      })
      .addCase(fetchNotificationsInboxThunk.pending, (state, action) => {
        if (action.meta.arg.append) {
          state.isLoadingMoreInbox = true;
        } else {
          state.isLoadingInbox = true;
        }
        state.error = null;
      })
      .addCase(fetchNotificationsInboxThunk.fulfilled, (state, action) => {
        state.isLoadingInbox = false;
        state.isLoadingMoreInbox = false;
        state.pagination = action.payload.pagination ?? state.pagination;
        state.unreadCount = action.payload.unreadCount;
        state.activeDevicesCount = action.payload.activeDevicesCount;
        if (action.payload.append) {
          const seen = new Set(state.items.map((item) => item.id));
          const fresh = action.payload.notifications.filter((n) => !seen.has(n.id));
          state.items = [...state.items, ...fresh];
        } else {
          state.items = action.payload.notifications;
        }
      })
      .addCase(fetchNotificationsInboxThunk.rejected, (state, action) => {
        state.isLoadingInbox = false;
        state.isLoadingMoreInbox = false;
        state.error =
          (typeof action.payload === "string" && action.payload) ||
          "Failed loading notifications.";
      })
      .addCase(markNotificationReadThunk.fulfilled, (state, action) => {
        state.unreadCount = action.payload.unreadCount;
        state.items = state.items.map((item) =>
          item.id === action.payload.notification.id
            ? { ...item, isRead: true, readAt: action.payload.notification.readAt }
            : item
        );
      })
      .addCase(markAllNotificationsReadThunk.fulfilled, (state) => {
        state.unreadCount = 0;
        const nowIso = new Date().toISOString();
        state.items = state.items.map((item) => ({
          ...item,
          isRead: true,
          readAt: item.readAt ?? nowIso,
        }));
      })
      .addCase(deleteNotificationThunk.fulfilled, (state, action) => {
        state.unreadCount = action.payload.unreadCount;
        const beforeLen = state.items.length;
        state.items = state.items.filter(
          (item) => item.id !== action.payload.notificationId
        );
        if (state.items.length < beforeLen) {
          state.pagination.total = Math.max(0, state.pagination.total - 1);
        }
      })
      .addMatcher(
        (action) =>
          action.type === "vendorAuth/signOut/fulfilled" ||
          action.type === "vendorAuth/signOut/rejected",
        (state) => {
          state.items = [];
          state.unreadCount = 0;
          state.activeDevicesCount = 0;
          state.pendingRoute = null;
          state.error = null;
        }
      );
  },
});

export const {
  prependRealtimeNotification,
  setUnreadCountFromRealtime,
  setPendingNotificationRoute,
  clearNotificationError,
} = notificationsSlice.actions;

export default notificationsSlice.reducer;
