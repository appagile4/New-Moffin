import Constants from "expo-constants";
import { Platform } from "react-native";

const BACKEND_PORT = 5005;

/**
 * Resolves the active Moffin Main Backend base URL automatically across
 * Expo Go (physical phone LAN IP), iOS Simulator, Android Emulator, and Web.
 */
export const getApiBaseUrl = (): string => {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configuredUrl) {
    return configuredUrl.replace(/\/+$/, "");
  }

  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(":")[0];
    if (host) {
      if ((host === "localhost" || host === "127.0.0.1") && Platform.OS === "android") {
        return `http://10.0.2.2:${BACKEND_PORT}/api`;
      }
      return `http://${host}:${BACKEND_PORT}/api`;
    }
  }

  if (Platform.OS === "web" && typeof window !== "undefined" && window.location?.hostname) {
    return `http://${window.location.hostname}:${BACKEND_PORT}/api`;
  }

  return Platform.OS === "android"
    ? `http://10.0.2.2:${BACKEND_PORT}/api`
    : `http://localhost:${BACKEND_PORT}/api`;
};
