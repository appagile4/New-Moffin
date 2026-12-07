import * as Notifications from "expo-notifications";
import { router, useRootNavigationState, useSegments } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import {
  isAndroidExpoGoRuntime,
  resolveNotificationRoute,
  setupAndroidNotificationChannelsAsync,
} from "@/services/pushNotifications";
import { subscribeVendorRealtime } from "@/services/socketClient";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  fetchNotificationsInboxThunk,
  markNotificationReadThunk,
  prependRealtimeNotification,
  refreshPermissionStateThunk,
  setPendingNotificationRoute,
  setUnreadCountFromRealtime,
  syncPushRegistrationThunk,
} from "@/store/slices/notificationsSlice";
import {
  fetchDashboardBundleThunk,
  fetchDocumentsThunk,
  fetchTiersBundleThunk,
  fetchTopUpsBundleThunk,
  fetchWithdrawalsBundleThunk,
} from "@/store/slices/vendorPortalSlice";
import type {
  AppNotificationItem,
  MoffinNotificationData,
  NotificationCategory,
} from "@/types/notifications";

const VALID_CATEGORIES = new Set<NotificationCategory>([
  "payment",
  "admin_response",
  "withdrawal",
  "wallet",
  "kyc",
  "account",
  "tier",
  "announcement",
  "maintenance",
  "promotion",
  "system",
]);

const normalizeCategory = (raw: unknown): NotificationCategory => {
  const val = String(raw ?? "announcement") as NotificationCategory;
  return VALID_CATEGORIES.has(val) ? val : "announcement";
};

export function PushNotificationBridge() {
  const dispatch = useAppDispatch();
  const rootNavigationState = useRootNavigationState();
  const segments = useSegments();

  const token = useAppSelector((state) => state.vendorAuth.token);
  const vendor = useAppSelector((state) => state.vendorAuth.vendor);
  const { unreadCount, pendingRoute, notificationsEnabled } = useAppSelector(
    (state) => state.notifications
  );

  const lastNotificationResponse = Notifications.useLastNotificationResponse();

  const handledResponseIdsRef = useRef<Set<string>>(new Set());
  const lastNativeTokenRef = useRef<string | null>(null);

  const tokenRef = useRef(token);
  const vendorIdRef = useRef(vendor?.id ?? null);
  const notificationsEnabledRef = useRef(notificationsEnabled);
  useEffect(() => {
    tokenRef.current = token;
    vendorIdRef.current = vendor?.id ?? null;
    notificationsEnabledRef.current = notificationsEnabled;
  }, [token, vendor?.id, notificationsEnabled]);

  // Ensure Android channels and update app badge count cleanly
  useEffect(() => {
    void setupAndroidNotificationChannelsAsync();
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const targetBadge = notificationsEnabled ? Math.min(99, unreadCount) : 0;
    void Notifications.setBadgeCountAsync(targetBadge).catch(
      () => undefined
    );
  }, [unreadCount, notificationsEnabled]);

  // Trigger push token registration + fetch inbox once vendor is authenticated
  useEffect(() => {
    if (!token || !vendor?.id) {
      return;
    }

    if (notificationsEnabled) {
      void dispatch(
        syncPushRegistrationThunk({
          authToken: token,
          userId: vendor.id,
          allowPrompt: true,
        })
      );
    }
    void dispatch(fetchNotificationsInboxThunk({ token }));
  }, [dispatch, token, vendor?.id, notificationsEnabled]);

  // Keep permission state & registration synced whenever user returns from Settings / background
  useEffect(() => {
    let prev = AppState.currentState ?? "active";
    const sub = AppState.addEventListener("change", (next) => {
      if (prev !== "active" && next === "active") {
        void dispatch(refreshPermissionStateThunk());
        const currentToken = tokenRef.current;
        const currentVendorId = vendorIdRef.current;
        if (currentToken && currentVendorId) {
          if (notificationsEnabledRef.current) {
            void dispatch(
              syncPushRegistrationThunk({
                authToken: currentToken,
                userId: currentVendorId,
                allowPrompt: false,
              })
            );
          }
          void dispatch(fetchNotificationsInboxThunk({ token: currentToken }));
        }
      }
      prev = next;
    });
    return () => sub.remove();
  }, [dispatch]);

  const refreshCategoryDomain = useCallback(
    (category: NotificationCategory) => {
      if (!tokenRef.current) return;
      if (category === "payment" || category === "wallet" || category === "account") {
        void dispatch(fetchDashboardBundleThunk({ silent: true }));
      } else if (category === "admin_response") {
        void dispatch(fetchTopUpsBundleThunk({ silent: true }));
        void dispatch(fetchDashboardBundleThunk({ silent: true }));
      } else if (category === "withdrawal") {
        void dispatch(fetchWithdrawalsBundleThunk({ silent: true }));
        void dispatch(fetchDashboardBundleThunk({ silent: true }));
      } else if (category === "kyc") {
        void dispatch(fetchDocumentsThunk());
      } else if (category === "tier") {
        void dispatch(fetchTiersBundleThunk({ silent: true }));
      }
    },
    [dispatch]
  );

  // Foreground OS push received + OS push tap response + native token rotation listeners
  useEffect(() => {
    if (Platform.OS === "web") return;

    const receivedSub = Notifications.addNotificationReceivedListener(
      (notification) => {
        const content = notification.request.content;
        const data = (content.data ?? {}) as MoffinNotificationData;
        const category = normalizeCategory(data.category);

        refreshCategoryDomain(category);

        if (tokenRef.current) {
          void dispatch(
            fetchNotificationsInboxThunk({ token: tokenRef.current })
          );
        }
      }
    );

    const handleNotificationResponse = (
      response: Notifications.NotificationResponse
    ) => {
      const responseKey = `${response.notification.request.identifier}:${response.actionIdentifier}`;
      if (handledResponseIdsRef.current.has(responseKey)) return;
      handledResponseIdsRef.current.add(responseKey);

      const data = (response.notification.request.content.data ??
        {}) as MoffinNotificationData;
      const notificationId =
        typeof data.notificationId === "string" ? data.notificationId : null;
      const targetRoute = resolveNotificationRoute(
        data,
        typeof data.screen === "string" ? data.screen : null
      );

      if (notificationId && tokenRef.current) {
        void dispatch(
          markNotificationReadThunk({
            token: tokenRef.current,
            notificationId,
          })
        );
      }

      dispatch(setPendingNotificationRoute(targetRoute));
    };

    const responseSub = Notifications.addNotificationResponseReceivedListener(
      handleNotificationResponse
    );

    let pushTokenSub: Notifications.EventSubscription | null = null;
    if (!isAndroidExpoGoRuntime()) {
      try {
        pushTokenSub = Notifications.addPushTokenListener((deviceToken) => {
          const currentToken = tokenRef.current;
          const currentVendorId = vendorIdRef.current;
          if (!currentToken || !currentVendorId || !notificationsEnabledRef.current) return;

          const serialized =
            typeof deviceToken.data === "string"
              ? deviceToken.data
              : JSON.stringify(deviceToken.data ?? "");
          if (!serialized || lastNativeTokenRef.current === serialized) {
            return;
          }
          lastNativeTokenRef.current = serialized;

          void dispatch(
            syncPushRegistrationThunk({
              authToken: currentToken,
              userId: currentVendorId,
              allowPrompt: false,
              devicePushToken: deviceToken,
            })
          );
        });
      } catch {
        // Remote push token listener is unsupported in Android Expo Go SDK 53+
      }
    }

    return () => {
      receivedSub.remove();
      responseSub.remove();
      pushTokenSub?.remove();
    };
  }, [dispatch, refreshCategoryDomain]);

  // Handle killed-app / cold-start notification launch
  useEffect(() => {
    if (
      Platform.OS === "web" ||
      !lastNotificationResponse ||
      lastNotificationResponse.actionIdentifier !==
        Notifications.DEFAULT_ACTION_IDENTIFIER
    ) {
      return;
    }

    const responseKey = `cold:${lastNotificationResponse.notification.request.identifier}`;
    if (handledResponseIdsRef.current.has(responseKey)) return;
    handledResponseIdsRef.current.add(responseKey);

    const data = (lastNotificationResponse.notification.request.content.data ??
      {}) as MoffinNotificationData;
    const notificationId =
      typeof data.notificationId === "string" ? data.notificationId : null;
    const targetRoute = resolveNotificationRoute(
      data,
      typeof data.screen === "string" ? data.screen : null
    );

    if (notificationId && tokenRef.current) {
      void dispatch(
        markNotificationReadThunk({
          token: tokenRef.current,
          notificationId,
        })
      );
    }

    dispatch(setPendingNotificationRoute(targetRoute));
  }, [dispatch, lastNotificationResponse]);

  // Execute deferred deep-link route only after navigation is mounted, splash ended, and vendor authenticated
  useEffect(() => {
    if (!pendingRoute) return;
    if (!rootNavigationState?.key) return;
    if (!token || !vendor) return;

    const firstSegment = segments[0];
    const isInsidePortal =
      firstSegment === "(vendor)" || firstSegment === "Screens";
    if (!isInsidePortal) return;

    dispatch(setPendingNotificationRoute(null));
    router.push(pendingRoute);
  }, [dispatch, pendingRoute, rootNavigationState?.key, segments, token, vendor]);

  // Foreground Socket.IO notification stream (instant inbox sync even in Expo Go / simulator)
  useEffect(() => {
    if (!token || !vendor?.id) return;

    const unsubscribe = subscribeVendorRealtime(
      ["notification:new", "notification:unread_count"],
      (evt, raw) => {
        if (evt === "notification:unread_count") {
          const payload = raw as { unreadCount?: unknown } | null;
          if (typeof payload?.unreadCount === "number") {
            dispatch(setUnreadCountFromRealtime(payload.unreadCount));
          }
          return;
        }

        const payload = raw as { notification?: AppNotificationItem } | null;
        const item = payload?.notification;
        if (!item || !item.id) return;

        dispatch(prependRealtimeNotification(item));
        refreshCategoryDomain(normalizeCategory(item.category));
      }
    );

    return () => unsubscribe();
  }, [dispatch, refreshCategoryDomain, token, vendor?.id]);

  return null;
}
