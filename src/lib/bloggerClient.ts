"use client";

import { io, type Socket } from "socket.io-client";
import type {
  BloggerAccountRecord,
  BloggerDashboardResponse,
  BlogPostRecord,
  WebsiteReviewRecord,
} from "@/types/website";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:5005/api"
).replace(/\/+$/, "");

const SOCKET_BASE_URL = API_BASE_URL.replace(/\/api$/, "");
const BLOGGER_TOKEN_STORAGE_KEY = "moffin_blogger_jwt";

export const getBloggerToken = (): string | null => {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(BLOGGER_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
};

export const setBloggerToken = (token: string | null): void => {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.sessionStorage.setItem(BLOGGER_TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(BLOGGER_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota issues; HttpOnly cookie remains active
  }
};

async function bloggerRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    isFormData?: boolean;
  } = {}
): Promise<T> {
  const token = getBloggerToken();
  const headers: Record<string, string> = {};
  if (!options.isFormData && options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? "GET",
    credentials: "include",
    headers,
    body:
      options.body === undefined
        ? undefined
        : options.isFormData
          ? (options.body as FormData)
          : JSON.stringify(options.body),
  });

  const json = (await res.json().catch(() => null)) as {
    success?: boolean;
    message?: string;
    data?: T;
  } | null;

  if (!res.ok || json?.success === false) {
    throw new Error(json?.message || `Request failed (${res.status})`);
  }

  return (json?.data !== undefined ? json.data : json) as T;
}

export const loginBloggerApi = async (payload: {
  email: string;
  password: string;
}): Promise<{ token: string; blogger: BloggerAccountRecord }> => {
  const data = await bloggerRequest<{
    token: string;
    blogger: BloggerAccountRecord;
  }>("/blogger/login", {
    method: "POST",
    body: payload,
  });
  setBloggerToken(data.token);
  return data;
};

export const logoutBloggerApi = async (): Promise<void> => {
  try {
    await bloggerRequest("/blogger/logout", { method: "POST" });
  } finally {
    setBloggerToken(null);
  }
};

export const fetchBloggerDashboardApi = (): Promise<BloggerDashboardResponse> =>
  bloggerRequest<BloggerDashboardResponse>("/blogger/dashboard");

export const createBloggerPostApi = (
  payload: Record<string, unknown>
): Promise<{ post: BlogPostRecord }> =>
  bloggerRequest<{ post: BlogPostRecord }>("/blogger/posts", {
    method: "POST",
    body: payload,
  });

export const updateBloggerPostApi = (
  postId: string,
  payload: Record<string, unknown>
): Promise<{ post: BlogPostRecord }> =>
  bloggerRequest<{ post: BlogPostRecord }>(`/blogger/posts/${postId}`, {
    method: "PATCH",
    body: payload,
  });

export const deleteBloggerPostApi = (
  postId: string
): Promise<{ deletedId: string }> =>
  bloggerRequest<{ deletedId: string }>(`/blogger/posts/${postId}`, {
    method: "DELETE",
  });

export const uploadBloggerCoverApi = (
  file: File
): Promise<{ url: string; publicId: string }> => {
  const form = new FormData();
  form.append("coverImage", file);
  return bloggerRequest<{ url: string; publicId: string }>(
    "/blogger/upload-image",
    {
      method: "POST",
      body: form,
      isFormData: true,
    }
  );
};

export const moderateBloggerReviewApi = (
  reviewId: string,
  payload: { status: "pending" | "approved" | "rejected"; bloggerNote?: string }
): Promise<{ review: WebsiteReviewRecord }> =>
  bloggerRequest<{ review: WebsiteReviewRecord }>(
    `/blogger/reviews/${reviewId}`,
    {
      method: "PATCH",
      body: payload,
    }
  );

export const subscribeBloggerRealtime = (
  onUpdate: (event: string, payload: unknown) => void
): (() => void) => {
  const token = getBloggerToken();
  const socket: Socket = io(SOCKET_BASE_URL, {
    auth: token ? { token } : undefined,
    withCredentials: true,
    transports: ["websocket", "polling"],
    reconnection: true,
  });

  socket.on("website:blog_updated", (p) => onUpdate("website:blog_updated", p));
  socket.on("website:review_updated", (p) =>
    onUpdate("website:review_updated", p)
  );

  return () => {
    socket.disconnect();
  };
};
