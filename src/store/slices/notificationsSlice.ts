import {
  createAsyncThunk,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";
import type { DevicePushToken } from "expo-notifications/build/Tokens.types";
import {
  fetchNotificationsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  triggerSelfTestNotificationApi,
} from "@/services/notificationsApi";
import {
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
  permissionState: PushPermissionState;
  canAskAgain: boolean;
  expoPushToken: string | null;
  statusNote: string | null;
  isLoadingInbox: boolean;
  isRegistering: boolean;
  isSendingTest: boolean;
  pendingRoute: RealVendorRoute | null;
  error: string | null;
}

const initialState: NotificationsState = {
  items: [],
  unreadCount: 0,
  activeDevicesCount: 0,
  permissionState: "undetermined",
  canAskAgain: true,
  expoPushToken: null,
  statusNote: null,
  isLoadingInbox: false,
  isRegistering: false,
  isSendingTest: false,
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

export const fetchNotificationsInboxThunk = createAsyncThunk(
  "notifications/fetchInbox",
  async (
    {
      token,
      category,
      unreadOnly,
    }: {
      token: string;
      category?: NotificationCategory | "all";
      unreadOnly?: boolean;
    },
    { rejectWithValue }
  ) => {
    try {
      return await fetchNotificationsApi(token, {
        page: 1,
        limit: 40,
        category,
        unreadOnly,
      });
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

export const sendSelfTestPushThunk = createAsyncThunk(
  "notifications/sendSelfTest",
  async (token: string, { rejectWithValue }) => {
    try {
      return await triggerSelfTestNotificationApi(token);
    } catch (error) {
      return rejectWithValue(
        error instanceof Error
          ? error.message
          : "Failed sending test notification."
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
      }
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
      .addCase(fetchNotificationsInboxThunk.pending, (state) => {
        state.isLoadingInbox = true;
        state.error = null;
      })
      .addCase(fetchNotificationsInboxThunk.fulfilled, (state, action) => {
        state.isLoadingInbox = false;
        state.items = action.payload.notifications;
        state.unreadCount = action.payload.unreadCount;
        state.activeDevicesCount = action.payload.activeDevicesCount;
      })
      .addCase(fetchNotificationsInboxThunk.rejected, (state, action) => {
        state.isLoadingInbox = false;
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
      .addCase(sendSelfTestPushThunk.pending, (state) => {
        state.isSendingTest = true;
        state.error = null;
      })
      .addCase(sendSelfTestPushThunk.fulfilled, (state) => {
        state.isSendingTest = false;
      })
      .addCase(sendSelfTestPushThunk.rejected, (state, action) => {
        state.isSendingTest = false;
        state.error =
          (typeof action.payload === "string" && action.payload) ||
          "Failed sending test notification.";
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
  setPendingNotificationRoute,
  clearNotificationError,
} = notificationsSlice.actions;

export default notificationsSlice.reducer;
