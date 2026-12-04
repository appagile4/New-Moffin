"use client";

import { io, type Socket } from "socket.io-client";
import { API_BASE_URL, SOCKET_BASE_URL } from "@/lib/apiConfig";
import type {
  BlogPostRecord,
  PublicWebsiteBundleResponse,
  WebsiteInquiryRecord,
  WebsiteReviewRecord,
} from "@/types/website";

async function publicRequest<T>(
  path: string,
  options: { method?: "GET" | "POST"; body?: unknown } = {}
): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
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

export const fetchPublicWebsiteBundle = (): Promise<PublicWebsiteBundleResponse> =>
  publicRequest<PublicWebsiteBundleResponse>("/website/public");

export const getPublicAppDownloadUrl = (cacheKey?: string | null): string => {
  const base = `${API_BASE_URL}/website/app-download`;
  if (!cacheKey) return base;
  return `${base}?v=${encodeURIComponent(cacheKey)}`;
};

export const fetchPublicBlogs = (params?: {
  category?: string;
  search?: string;
}): Promise<{ blogs: BlogPostRecord[] }> => {
  const qs = new URLSearchParams();
  if (params?.category) qs.set("category", params.category);
  if (params?.search) qs.set("search", params.search);
  const query = qs.toString() ? `?${qs.toString()}` : "";
  return publicRequest<{ blogs: BlogPostRecord[] }>(`/website/blogs${query}`);
};

export const fetchPublicBlogBySlug = (
  slug: string
): Promise<{ post: BlogPostRecord }> =>
  publicRequest<{ post: BlogPostRecord }>(
    `/website/blogs/${encodeURIComponent(slug)}`
  );

export const submitWebsiteInquiry = (payload: {
  fullName: string;
  email: string;
  phone?: string;
  company?: string;
  industry?: string;
  country?: string;
  selectedProducts?: string[];
  monthlyVolume?: string;
  notes?: string;
  sourcePage?: string;
}): Promise<{ inquiry: WebsiteInquiryRecord }> =>
  publicRequest<{ inquiry: WebsiteInquiryRecord }>("/website/inquiries", {
    method: "POST",
    body: payload,
  });

export const submitWebsiteReview = (payload: {
  reviewerName: string;
  companyName?: string;
  roleOrLocation?: string;
  rating: number;
  quote: string;
  reviewType?: "customer_story" | "article_review";
  blogPostId?: string;
}): Promise<{ review: WebsiteReviewRecord }> =>
  publicRequest<{ review: WebsiteReviewRecord }>("/website/reviews", {
    method: "POST",
    body: payload,
  });

let publicSocket: Socket | null = null;
const publicSubscribers = new Set<(event: string, payload: unknown) => void>();

export const subscribePublicWebsiteRealtime = (
  cb: (event: string, payload: unknown) => void
): (() => void) => {
  publicSubscribers.add(cb);

  if (!publicSocket) {
    publicSocket = io(SOCKET_BASE_URL, {
      auth: { publicWebsite: true },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1500,
    });

    for (const evt of [
      "website:settings_updated",
      "website:blog_updated",
      "website:review_updated",
    ]) {
      publicSocket.on(evt, (payload) => {
        for (const fn of publicSubscribers) {
          fn(evt, payload);
        }
      });
    }
  }

  return () => {
    publicSubscribers.delete(cb);
    if (publicSubscribers.size === 0 && publicSocket) {
      publicSocket.disconnect();
      publicSocket = null;
    }
  };
};
