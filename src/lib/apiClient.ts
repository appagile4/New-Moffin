import { API_BASE_URL } from "@/lib/apiConfig";

let inMemoryAccessToken: string | null = null;
let pendingRefreshPromise: Promise<boolean> | null = null;

export const setAccessToken = (token: string | null): void => {
  inMemoryAccessToken = token;
};

export const getAccessToken = (): string | null => inMemoryAccessToken;

export class ApiRequestError extends Error {
  status: number;
  payload: unknown;

  constructor(message: string, status: number, payload?: unknown) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.payload = payload;
  }
}

const attemptSessionRefresh = async (): Promise<boolean> => {
  if (pendingRefreshPromise) return pendingRefreshPromise;

  pendingRefreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/admin/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        inMemoryAccessToken = null;
        return false;
      }
      const json = (await res.json()) as { data?: { token?: string } };
      if (json.data?.token) {
        inMemoryAccessToken = json.data.token;
      }
      return true;
    } catch {
      return false;
    } finally {
      pendingRefreshPromise = null;
    }
  })();

  return pendingRefreshPromise;
};

export const ensureAdminAccessToken = async (): Promise<boolean> => {
  if (inMemoryAccessToken) return true;
  return attemptSessionRefresh();
};

export async function apiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    isFormData?: boolean;
    skipRefresh?: boolean;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const {
    method = "GET",
    body,
    isFormData = false,
    skipRefresh = false,
    signal,
  } = options;

  const buildHeaders = (): HeadersInit => {
    const headers: Record<string, string> = {};
    if (!isFormData && body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (inMemoryAccessToken) {
      headers.Authorization = `Bearer ${inMemoryAccessToken}`;
    }
    return headers;
  };

  const execute = () =>
    fetch(`${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`, {
      method,
      credentials: "include",
      headers: buildHeaders(),
      signal,
      body:
        body === undefined
          ? undefined
          : isFormData
            ? (body as FormData)
            : JSON.stringify(body),
    });

  let res = await execute();

  if (res.status === 401 && !skipRefresh && !path.startsWith("/admin/login") && !path.startsWith("/admin/verify-otp")) {
    const refreshed = await attemptSessionRefresh();
    if (refreshed) {
      res = await execute();
    }
  }

  const rawText = await res.text();
  let parsed: { success?: boolean; message?: string; data?: T } | null = null;
  try {
    parsed = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok || parsed?.success === false) {
    throw new ApiRequestError(
      parsed?.message || `Request failed with status ${res.status}`,
      res.status,
      parsed
    );
  }

  return (parsed?.data !== undefined ? parsed.data : (parsed as unknown)) as T;
}

const INR_FORMATTER = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export const formatINR = (value: number | string | null | undefined): string => {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "₹0.00";
  return INR_FORMATTER.format(num);
};

export const formatCompactINR = (value: number | string | null | undefined): string => {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "₹0";
  if (Math.abs(num) >= 10000000) return `₹${(num / 10000000).toFixed(2)}Cr`;
  if (Math.abs(num) >= 100000) return `₹${(num / 100000).toFixed(2)}L`;
  if (Math.abs(num) >= 1000) return `₹${(num / 1000).toFixed(1)}K`;
  return `₹${num.toFixed(0)}`;
};

export const formatDateTime = (value?: string | null): string => {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  return DATE_TIME_FORMATTER.format(date);
};
