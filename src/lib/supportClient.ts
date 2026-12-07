import { API_BASE_URL } from "@/lib/apiConfig";
import { ensureAdminAccessToken, getAccessToken } from "@/lib/apiClient";
import type { SupportActorMode } from "@/types/support";

const SUPPORT_TOKEN_KEY = "moffin_support_token";
const REQUESTER_TOKEN_KEY = "moffin_support_requester_token";
const REQUESTER_ROLE_KEY = "moffin_support_requester_role";

let inMemorySupportToken: string | null = null;
let inMemoryRequesterToken: string | null = null;

export const getSupportStaffToken = (): string | null => {
  if (inMemorySupportToken) return inMemorySupportToken;
  if (typeof window === "undefined") return null;
  const stored = window.sessionStorage.getItem(SUPPORT_TOKEN_KEY);
  inMemorySupportToken = stored;
  return stored;
};

export const setSupportStaffToken = (token: string | null): void => {
  inMemorySupportToken = token;
  if (typeof window === "undefined") return;
  if (token) {
    window.sessionStorage.setItem(SUPPORT_TOKEN_KEY, token);
  } else {
    window.sessionStorage.removeItem(SUPPORT_TOKEN_KEY);
  }
};

export const getRequesterSupportToken = (): string | null => {
  if (inMemoryRequesterToken) return inMemoryRequesterToken;
  if (typeof window === "undefined") return null;
  const stored = window.sessionStorage.getItem(REQUESTER_TOKEN_KEY);
  inMemoryRequesterToken = stored;
  return stored;
};

export const getRequesterSupportRole = (): "client" | "vendor" | null => {
  if (typeof window === "undefined") return null;
  const val = window.sessionStorage.getItem(REQUESTER_ROLE_KEY);
  return val === "client" || val === "vendor" ? val : null;
};

export const setRequesterSupportSession = (
  token: string | null,
  role?: "client" | "vendor" | null
): void => {
  inMemoryRequesterToken = token;
  if (typeof window === "undefined") return;
  if (token && role) {
    window.sessionStorage.setItem(REQUESTER_TOKEN_KEY, token);
    window.sessionStorage.setItem(REQUESTER_ROLE_KEY, role);
  } else {
    window.sessionStorage.removeItem(REQUESTER_TOKEN_KEY);
    window.sessionStorage.removeItem(REQUESTER_ROLE_KEY);
  }
};

export class SupportApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const resolveActorToken = async (
  actor: SupportActorMode
): Promise<string | null> => {
  if (actor === "admin") {
    let token = getAccessToken();
    if (!token) {
      await ensureAdminAccessToken();
      token = getAccessToken();
    }
    return token;
  }
  if (actor === "client" || actor === "vendor") {
    return getRequesterSupportToken();
  }
  return getSupportStaffToken();
};

export async function supportRequest<T>(
  path: string,
  options: {
    actor?: SupportActorMode;
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const actor: SupportActorMode = options.actor ?? "support_staff";
  const token = await resolveActorToken(actor);

  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials: "include",
    cache: "no-store",
    signal: options.signal,
  });

  if (res.status === 401 && actor === "admin") {
    const refreshed = await ensureAdminAccessToken();
    if (refreshed) {
      const nextToken = getAccessToken();
      if (nextToken) headers.Authorization = `Bearer ${nextToken}`;
      res = await fetch(`${API_BASE_URL}${path}`, {
        method: options.method ?? "GET",
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        credentials: "include",
        cache: "no-store",
        signal: options.signal,
      });
    }
  }

  const json = (await res.json().catch(() => null)) as {
    success?: boolean;
    message?: string;
    data?: T;
  } | null;

  if (!res.ok || json?.success === false) {
    if (res.status === 401 && actor === "support_staff" && !path.startsWith("/support/auth/login")) {
      setSupportStaffToken(null);
    }
    throw new SupportApiError(
      json?.message || `Support API request failed (${res.status})`,
      res.status
    );
  }

  return (json?.data !== undefined ? json.data : json) as T;
}

export async function uploadSupportFormData<T>(
  path: string,
  formData: FormData,
  options: {
    actor?: SupportActorMode;
    onProgress?: (percent: number) => void;
  } = {}
): Promise<T> {
  const actor: SupportActorMode = options.actor ?? "support_staff";
  const token = await resolveActorToken(actor);

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}${path}`);
    xhr.withCredentials = true;
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && options.onProgress) {
        options.onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };
    xhr.onload = () => {
      let json: { success?: boolean; message?: string; data?: T } | null = null;
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        json = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && json?.success !== false) {
        resolve((json?.data !== undefined ? json.data : json) as T);
      } else {
        reject(
          new SupportApiError(
            json?.message || `Upload failed (${xhr.status})`,
            xhr.status || 500
          )
        );
      }
    };
    xhr.onerror = () => {
      reject(new SupportApiError("Network error while uploading attachment.", 0));
    };
    xhr.send(formData);
  });
}

export async function fetchAttachmentSignedUrl(
  attachmentId: string,
  mode: "preview" | "download",
  actor: SupportActorMode = "support_staff"
): Promise<{
  signedUrl: string;
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
}> {
  return supportRequest(
    `/support/attachments/${encodeURIComponent(attachmentId)}/access?mode=${mode}`,
    { actor }
  );
}

export async function downloadSupportAnalyticsCsv(
  params: Record<string, string>,
  actor: SupportActorMode = "support_staff"
): Promise<void> {
  const token = await resolveActorToken(actor);
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(
    `${API_BASE_URL}/support/analytics/export${qs ? `?${qs}` : ""}`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      credentials: "include",
    }
  );
  if (!res.ok) {
    throw new SupportApiError("Failed to export CSV report.", res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `moffin-support-report-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
