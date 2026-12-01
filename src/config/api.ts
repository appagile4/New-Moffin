import Constants from "expo-constants";
import { Platform } from "react-native";

const DEFAULT_BACKEND_PORT = 5000;

const normalizeApiUrl = (rawUrl: string): string => {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  return trimmed.endsWith("/api") ? trimmed : `${trimmed}/api`;
};

const getFallbackOrigin = (): string => {
  const port =
    Number(process.env.EXPO_PUBLIC_BACKEND_PORT?.trim()) ||
    DEFAULT_BACKEND_PORT;

  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(":")[0];
    if (host) {
      if (
        (host === "localhost" || host === "127.0.0.1") &&
        Platform.OS === "android"
      ) {
        return `http://10.0.2.2:${port}`;
      }
      return `http://${host}:${port}`;
    }
  }

  if (
    Platform.OS === "web" &&
    typeof window !== "undefined" &&
    window.location?.hostname
  ) {
    return `http://${window.location.hostname}:${port}`;
  }

  return Platform.OS === "android"
    ? `http://10.0.2.2:${port}`
    : `http://localhost:${port}`;
};

/**
 * Single source of truth for the Moffin Main Backend REST API base URL.
 * Reads `EXPO_PUBLIC_API_URL` from `App/.env` (accepts with or without `/api`)
 * and falls back cleanly across physical devices, simulators, emulators, and web.
 */
export const getApiBaseUrl = (): string => {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configuredUrl) {
    return normalizeApiUrl(configuredUrl);
  }

  return `${getFallbackOrigin()}/api`;
};

/**
 * Single source of truth for the Moffin Main Backend Socket.IO origin.
 * Uses `EXPO_PUBLIC_SOCKET_URL` when set, otherwise derives from `getApiBaseUrl()`.
 */
export const getSocketBaseUrl = (): string => {
  const configuredSocketUrl = process.env.EXPO_PUBLIC_SOCKET_URL?.trim();
  if (configuredSocketUrl) {
    return configuredSocketUrl.replace(/\/+$/, "").replace(/\/api$/, "");
  }

  return getApiBaseUrl().replace(/\/+$/, "").replace(/\/api$/, "");
};
