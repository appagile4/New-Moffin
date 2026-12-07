const LIVE_API_URL = "https://api.mofinn.net/api";

const normalizeApiUrl = (rawUrl: string): string => {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  return trimmed.endsWith("/api") ? trimmed : `${trimmed}/api`;
};

/**
 * Single source of truth for the Mofinn Main Backend REST API base URL.
 * Uses `EXPO_PUBLIC_API_URL` when explicitly set (accepts with or without `/api`),
 * and otherwise defaults to the live HTTPS backend (`https://api.mofinn.net/api`)
 * across development, preview, and production builds.
 */
export const getApiBaseUrl = (): string => {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configuredUrl) {
    return normalizeApiUrl(configuredUrl);
  }

  return LIVE_API_URL;
};

/**
 * Single source of truth for the Mofinn Main Backend Socket.IO origin.
 * Uses `EXPO_PUBLIC_SOCKET_URL` when set, otherwise derives from `getApiBaseUrl()`.
 */
export const getSocketBaseUrl = (): string => {
  const configuredSocketUrl = process.env.EXPO_PUBLIC_SOCKET_URL?.trim();
  if (configuredSocketUrl) {
    return configuredSocketUrl.replace(/\/+$/, "").replace(/\/api$/, "");
  }

  return getApiBaseUrl().replace(/\/+$/, "").replace(/\/api$/, "");
};
