const rawApiUrl = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:5005/api"
)
  .trim()
  .replace(/\/+$/, "");

export const API_BASE_URL = rawApiUrl.endsWith("/api")
  ? rawApiUrl
  : `${rawApiUrl}/api`;

export const SOCKET_BASE_URL = API_BASE_URL.replace(/\/api$/, "");
