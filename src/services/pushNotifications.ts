import AsyncStorage from "@react-native-async-storage/async-storage";
import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import {
  AndroidImportance,
  AndroidNotificationVisibility,
} from "expo-notifications/build/NotificationChannelManager.types";
import { IosAuthorizationStatus } from "expo-notifications/build/NotificationPermissions.types";
import type { DevicePushToken } from "expo-notifications/build/Tokens.types";
import { Linking, Platform } from "react-native";
import {
  registerPushTokenApi,
  unregisterPushTokenApi,
} from "@/services/notificationsApi";
import type {
  MoffinNotificationData,
  PushPermissionState,
  RealVendorRoute,
  RegisterPushTokenPayload,
} from "@/types/notifications";

const STORAGE_PUSH_TOKEN_KEY = "@moffin_expo_push_token";
const STORAGE_REGISTERED_SIG_KEY = "@moffin_expo_push_registered_sig";
const STORAGE_PROMPTED_KEY = "@moffin_push_permission_prompted";
const STORAGE_NOTIFICATIONS_ENABLED_KEY = "@moffin_notifications_enabled";

let foregroundNotificationsAllowed = true;

export const getNotificationEnabledPrefAsync = async (): Promise<boolean> => {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_NOTIFICATIONS_ENABLED_KEY);
    const enabled = raw !== "false";
    foregroundNotificationsAllowed = enabled;
    return enabled;
  } catch {
    return true;
  }
};

export const setNotificationEnabledPrefAsync = async (
  enabled: boolean
): Promise<boolean> => {
  foregroundNotificationsAllowed = enabled;
  try {
    await AsyncStorage.setItem(
      STORAGE_NOTIFICATIONS_ENABLED_KEY,
      enabled ? "true" : "false"
    );
  } catch {
    // non-fatal
  }
  return enabled;
};

export const isAndroidExpoGoRuntime = (): boolean => {
  try {
    return Platform.OS === "android" && isRunningInExpoGo();
  } catch {
    return false;
  }
};

// Foreground presentation behavior respects user's in-app notification toggle
try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: foregroundNotificationsAllowed,
      shouldShowList: foregroundNotificationsAllowed,
      shouldPlaySound: foregroundNotificationsAllowed,
      shouldSetBadge: foregroundNotificationsAllowed,
    }),
  });
} catch {
  // Ignore handler setup errors on unsupported runtimes
}

let channelsConfigured = false;
let channelSetupPromise: Promise<void> | null = null;

export const setupAndroidNotificationChannelsAsync = async (): Promise<void> => {
  if (
    Platform.OS !== "android" ||
    channelsConfigured ||
    isAndroidExpoGoRuntime()
  ) {
    return;
  }
  if (channelSetupPromise) {
    return channelSetupPromise;
  }

  channelSetupPromise = (async () => {
    try {
      await Promise.allSettled([
        Notifications.setNotificationChannelAsync("default", {
          name: "General Alerts",
          description: "Default Mofinn alerts",
          importance: AndroidImportance.HIGH,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: "#2621F3",
          lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
          showBadge: true,
        }),
        Notifications.setNotificationChannelAsync("payments", {
          name: "Payments & Wallet Credits",
          description: "Incoming client payment alerts and wallet credits",
          importance: AndroidImportance.MAX,
          vibrationPattern: [0, 300, 150, 300],
          lightColor: "#16A34A",
          enableLights: true,
          enableVibrate: true,
          lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
          showBadge: true,
        }),
        Notifications.setNotificationChannelAsync("admin_updates", {
          name: "Admin Responses & Approvals",
          description: "Admin responses on top-ups, rejections, and compliance",
          importance: AndroidImportance.MAX,
          vibrationPattern: [0, 250, 200, 250],
          lightColor: "#2621F3",
          enableLights: true,
          enableVibrate: true,
          lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
          showBadge: true,
        }),
        Notifications.setNotificationChannelAsync("withdrawals", {
          name: "Commission Withdrawals",
          description: "Payout sent notices and settlement updates",
          importance: AndroidImportance.MAX,
          vibrationPattern: [0, 250, 200, 250],
          lightColor: "#7E22CE",
          enableLights: true,
          enableVibrate: true,
          lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
          showBadge: true,
        }),
        Notifications.setNotificationChannelAsync("account_kyc", {
          name: "KYC, Account & Tiers",
          description: "Account verification, documents, and tier promotions",
          importance: AndroidImportance.HIGH,
          vibrationPattern: [0, 200, 150, 200],
          lightColor: "#0F766E",
          lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
          showBadge: true,
        }),
        Notifications.setNotificationChannelAsync("announcements", {
          name: "Platform Announcements",
          description: "System announcements and general updates",
          importance: AndroidImportance.DEFAULT,
          lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
          showBadge: true,
        }),
      ]);
      channelsConfigured = true;
    } catch {
      // Safe fallback on restricted Android runtimes
    } finally {
      channelSetupPromise = null;
    }
  })();

  return channelSetupPromise;
};

const mapPermissionStatus = (
  status: Notifications.NotificationPermissionsStatus
): PushPermissionState => {
  if (status.granted) return "granted";
  if (
    Platform.OS === "ios" &&
    status.ios?.status === IosAuthorizationStatus.PROVISIONAL
  ) {
    return "provisional";
  }
  if (status.status === "denied") return "denied";
  return "undetermined";
};

export const getNotificationPermissionStateAsync =
  async (): Promise<PushPermissionState> => {
    if (Platform.OS === "web") return "unavailable";
    try {
      const current = await Notifications.getPermissionsAsync();
      return mapPermissionStatus(current);
    } catch {
      return "unavailable";
    }
  };

export const ensureNotificationPermissionsAsync = async ({
  allowPrompt,
  forcePrompt = false,
}: {
  allowPrompt: boolean;
  forcePrompt?: boolean;
}): Promise<{
  state: PushPermissionState;
  canAskAgain: boolean;
}> => {
  if (Platform.OS === "web") {
    return { state: "unavailable", canAskAgain: false };
  }

  await setupAndroidNotificationChannelsAsync();

  const existing = await Notifications.getPermissionsAsync();
  const mappedExisting = mapPermissionStatus(existing);
  if (mappedExisting === "granted" || mappedExisting === "provisional") {
    return { state: mappedExisting, canAskAgain: true };
  }

  if (!allowPrompt) {
    return { state: mappedExisting, canAskAgain: existing.canAskAgain };
  }

  const alreadyPrompted =
    (await AsyncStorage.getItem(STORAGE_PROMPTED_KEY)) === "1";

  // Respect Android/iOS prompt etiquette: avoid nagging on every app open after refusal
  if (!forcePrompt && alreadyPrompted && existing.status === "denied") {
    return { state: "denied", canAskAgain: existing.canAskAgain };
  }

  if (!existing.canAskAgain && !forcePrompt) {
    return { state: "denied", canAskAgain: false };
  }

  await AsyncStorage.setItem(STORAGE_PROMPTED_KEY, "1");
  const requested = await Notifications.requestPermissionsAsync({
    ios: {
      allowAlert: true,
      allowBadge: true,
      allowSound: true,
    },
  });

  return {
    state: mapPermissionStatus(requested),
    canAskAgain: requested.canAskAgain,
  };
};

export const openAppNotificationSettingsAsync = async (): Promise<void> => {
  await Linking.openSettings();
};

export const getEasProjectId = (): string | undefined => {
  const fromExpoConfig = (
    Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined
  )?.eas?.projectId;
  const fromEasConfig = (Constants as { easConfig?: { projectId?: string } })
    .easConfig?.projectId;
  return (fromExpoConfig || fromEasConfig)?.trim() || undefined;
};

export const getDeviceRegistrationMetadata = (): Omit<
  RegisterPushTokenPayload,
  "expoPushToken"
> => {
  const platform: "ios" | "android" | "web" =
    Platform.OS === "ios"
      ? "ios"
      : Platform.OS === "android"
        ? "android"
        : "web";

  const deviceId =
    Device.osInternalBuildId ||
    Device.modelId ||
    `${Device.brand ?? "unknown"}-${Device.modelName ?? platform}`;

  const deviceName =
    Device.deviceName ||
    [Device.manufacturer, Device.modelName].filter(Boolean).join(" ") ||
    `${platform.toUpperCase()} Device`;

  const appVersion = Constants.expoConfig?.version ?? "1.0.0";

  return {
    platform,
    deviceId,
    deviceName,
    appVersion,
  };
};

export interface AcquirePushTokenResult {
  token: string | null;
  permissionState: PushPermissionState;
  canAskAgain: boolean;
  reason?: string;
}

export const acquireExpoPushTokenAsync = async ({
  allowPrompt,
  forcePrompt = false,
  devicePushToken,
}: {
  allowPrompt: boolean;
  forcePrompt?: boolean;
  devicePushToken?: DevicePushToken;
}): Promise<AcquirePushTokenResult> => {
  if (Platform.OS === "web") {
    return {
      token: null,
      permissionState: "unavailable",
      canAskAgain: false,
      reason: "Remote Expo Push tokens require iOS or Android native builds.",
    };
  }

  if (isAndroidExpoGoRuntime()) {
    const state = await getNotificationPermissionStateAsync();
    return {
      token: null,
      permissionState: state,
      canAskAgain: false,
      reason:
        "Remote Android push notifications require a development build (APK/AAB) on Expo SDK 53+. In-app realtime alerts remain active.",
    };
  }

  await setupAndroidNotificationChannelsAsync();

  if (!Device.isDevice) {
    const state = await getNotificationPermissionStateAsync();
    return {
      token: null,
      permissionState: state,
      canAskAgain: false,
      reason:
        "Running on simulator/emulator. Use a physical iOS or Android device with an EAS development build for real remote push tokens.",
    };
  }

  const { state, canAskAgain } = await ensureNotificationPermissionsAsync({
    allowPrompt,
    forcePrompt,
  });

  if (state !== "granted" && state !== "provisional") {
    return {
      token: null,
      permissionState: state,
      canAskAgain,
      reason: canAskAgain
        ? "Notification permission has not been granted yet."
        : "Notification permission denied. Enable notifications in device Settings.",
    };
  }

  const projectId = getEasProjectId();
  if (!projectId) {
    return {
      token: null,
      permissionState: state,
      canAskAgain,
      reason: "Missing extra.eas.projectId in app.json.",
    };
  }

  try {
    const tokenObj = await Notifications.getExpoPushTokenAsync({
      projectId,
      ...(devicePushToken ? { devicePushToken } : {}),
    });
    const pushToken = tokenObj.data?.trim();
    if (!pushToken) {
      return {
        token: null,
        permissionState: state,
        canAskAgain,
        reason: "Expo returned an empty push token.",
      };
    }

    await AsyncStorage.setItem(STORAGE_PUSH_TOKEN_KEY, pushToken);
    return {
      token: pushToken,
      permissionState: state,
      canAskAgain,
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed acquiring Expo push token.";
    return {
      token: null,
      permissionState: state,
      canAskAgain,
      reason: msg,
    };
  }
};

let inFlightSyncPromise: Promise<AcquirePushTokenResult> | null = null;
let inFlightSyncKey: string | null = null;

export const syncDevicePushTokenWithBackendAsync = async ({
  authToken,
  userId,
  allowPrompt = true,
  forcePrompt = false,
  forceReRegister = false,
  devicePushToken,
}: {
  authToken: string;
  userId: string;
  allowPrompt?: boolean;
  forcePrompt?: boolean;
  forceReRegister?: boolean;
  devicePushToken?: DevicePushToken;
}): Promise<AcquirePushTokenResult> => {
  const dedupeKey = `${userId}:${forceReRegister ? "force" : "normal"}`;
  if (inFlightSyncPromise && inFlightSyncKey === dedupeKey) {
    return inFlightSyncPromise;
  }

  const runSync = async (): Promise<AcquirePushTokenResult> => {
    const result = await acquireExpoPushTokenAsync({
      allowPrompt,
      forcePrompt,
      devicePushToken,
    });
    if (!result.token) {
      return result;
    }

    const meta = getDeviceRegistrationMetadata();
    const signature = `${userId}:${result.token}:${meta.appVersion ?? ""}`;
    const previousSig = await AsyncStorage.getItem(STORAGE_REGISTERED_SIG_KEY);

    if (!forceReRegister && previousSig === signature) {
      return result;
    }

    try {
      await registerPushTokenApi(authToken, {
        expoPushToken: result.token,
        ...meta,
      });
      await AsyncStorage.setItem(STORAGE_REGISTERED_SIG_KEY, signature);
      return result;
    } catch (err) {
      return {
        ...result,
        reason:
          err instanceof Error
            ? err.message
            : "Failed registering push token with server.",
      };
    }
  };

  inFlightSyncKey = dedupeKey;
  inFlightSyncPromise = runSync().finally(() => {
    inFlightSyncPromise = null;
    inFlightSyncKey = null;
  });

  return inFlightSyncPromise;
};

export const unregisterCachedPushTokenOnSignOutAsync = async (
  authToken: string | null
): Promise<void> => {
  try {
    const cachedPushToken = await AsyncStorage.getItem(STORAGE_PUSH_TOKEN_KEY);
    if (authToken && cachedPushToken) {
      await Promise.race([
        unregisterPushTokenApi(authToken, cachedPushToken).catch(
          () => undefined
        ),
        new Promise((resolve) => setTimeout(resolve, 3500)),
      ]);
    }
  } finally {
    await AsyncStorage.removeItem(STORAGE_REGISTERED_SIG_KEY).catch(
      () => undefined
    );
    await Notifications.setBadgeCountAsync(0).catch(() => undefined);
  }
};

export const disableNotificationsForDeviceAsync = async (
  authToken: string | null
): Promise<{
  notificationsEnabled: false;
  permissionState: PushPermissionState;
}> => {
  await setNotificationEnabledPrefAsync(false);
  await unregisterCachedPushTokenOnSignOutAsync(authToken);
  const permissionState = await getNotificationPermissionStateAsync();
  return { notificationsEnabled: false, permissionState };
};

export const enableNotificationsForDeviceAsync = async ({
  authToken,
  userId,
}: {
  authToken: string | null;
  userId: string | null;
}): Promise<{
  notificationsEnabled: boolean;
  syncResult: AcquirePushTokenResult | null;
  permissionState: PushPermissionState;
}> => {
  await setNotificationEnabledPrefAsync(true);
  if (authToken && userId) {
    const syncResult = await syncDevicePushTokenWithBackendAsync({
      authToken,
      userId,
      allowPrompt: true,
      forcePrompt: true,
      forceReRegister: true,
    });
    return {
      notificationsEnabled: true,
      syncResult,
      permissionState: syncResult.permissionState,
    };
  }
  const permissionState = await getNotificationPermissionStateAsync();
  return { notificationsEnabled: true, syncResult: null, permissionState };
};

export const getCachedExpoPushTokenAsync = async (): Promise<string | null> => {
  try {
    return await AsyncStorage.getItem(STORAGE_PUSH_TOKEN_KEY);
  } catch {
    return null;
  }
};

const VALID_VENDOR_ROUTES = new Set<RealVendorRoute>([
  "/(vendor)/dashboard",
  "/(vendor)/commission",
  "/(vendor)/statement",
  "/(vendor)/profile",
  "/Screens/vendor/topups",
  "/Screens/vendor/withdrawals",
  "/Screens/vendor/documents",
  "/Screens/vendor/tiers",
  "/Screens/vendor/wallets",
  "/Screens/vendor/bank-accounts",
]);

export const resolveNotificationRoute = (
  data: MoffinNotificationData | undefined,
  explicitScreen?: string | null
): RealVendorRoute => {
  const rawScreen = (explicitScreen || data?.screen || "").trim();
  if (rawScreen && VALID_VENDOR_ROUTES.has(rawScreen as RealVendorRoute)) {
    return rawScreen as RealVendorRoute;
  }

  const type = String(data?.type ?? "").toLowerCase();
  const category = String(data?.category ?? "").toLowerCase();

  if (
    type.includes("topup") ||
    category === "admin_response" ||
    Boolean(data?.topUpRequestId) ||
    Boolean(data?.topUpId)
  ) {
    return "/Screens/vendor/topups";
  }
  if (
    type.includes("withdrawal") ||
    category === "withdrawal" ||
    Boolean(data?.withdrawalId)
  ) {
    return "/Screens/vendor/withdrawals";
  }
  if (type.includes("commission")) {
    return "/(vendor)/commission";
  }
  if (type.includes("bank")) {
    return "/Screens/vendor/bank-accounts";
  }
  if (type.includes("payment_method") || type.includes("wallet_method")) {
    return "/Screens/vendor/wallets";
  }
  if (
    category === "wallet" ||
    type.includes("wallet_credit") ||
    type.includes("wallet_debit") ||
    type.includes("payment") ||
    category === "payment" ||
    Boolean(data?.transactionId) ||
    Boolean(data?.relatedTransactionId)
  ) {
    return "/(vendor)/statement";
  }
  if (type.includes("document") || Boolean(data?.documentId)) {
    return "/Screens/vendor/documents";
  }
  if (type.includes("tier") || type.includes("silver") || category === "tier") {
    return "/Screens/vendor/tiers";
  }
  if (category === "kyc" || category === "account") {
    return "/(vendor)/profile";
  }
  if (
    category === "announcement" ||
    category === "maintenance" ||
    category === "promotion" ||
    category === "system" ||
    Boolean(data?.broadcastId)
  ) {
    return "/(vendor)/dashboard";
  }

  return "/(vendor)/dashboard";
};
