import { getApiBaseUrl } from "@/config/api";
import { parseApiResponse, wrapNetworkCall } from "@/services/vendorAuthApi";
import type {
  AppNotificationItem,
  NotificationCategory,
  NotificationListResponse,
  RegisterPushTokenPayload,
} from "@/types/notifications";

const authJsonHeaders = (token: string): Record<string, string> => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/json",
  "Content-Type": "application/json",
});

export const registerPushTokenApi = async (
  token: string,
  payload: RegisterPushTokenPayload
): Promise<{
  device: {
    id: string;
    platform: string;
    deviceName: string | null;
    isActive: boolean;
  };
}> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(`${getApiBaseUrl()}/notifications/register-token`, {
      method: "POST",
      headers: authJsonHeaders(token),
      body: JSON.stringify(payload),
    });
    return parseApiResponse(res);
  });
};

export const unregisterPushTokenApi = async (
  token: string,
  expoPushToken: string
): Promise<{ unregistered: boolean; updatedCount: number }> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(`${getApiBaseUrl()}/notifications/unregister-token`, {
      method: "DELETE",
      headers: authJsonHeaders(token),
      body: JSON.stringify({ expoPushToken }),
    });
    return parseApiResponse(res);
  });
};

export const fetchNotificationsApi = async (
  token: string,
  query: {
    page?: number;
    limit?: number;
    category?: NotificationCategory | "all";
    unreadOnly?: boolean;
  } = {}
): Promise<NotificationListResponse> => {
  return wrapNetworkCall(async () => {
    const params = new URLSearchParams();
    if (query.page) params.set("page", String(query.page));
    if (query.limit) params.set("limit", String(query.limit));
    if (query.category && query.category !== "all") {
      params.set("category", query.category);
    }
    if (query.unreadOnly) {
      params.set("unreadOnly", "true");
    }

    const qs = params.toString();
    const res = await fetch(
      `${getApiBaseUrl()}/notifications${qs ? `?${qs}` : ""}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      }
    );
    return parseApiResponse<NotificationListResponse>(res);
  });
};

export const markNotificationReadApi = async (
  token: string,
  notificationId: string
): Promise<{ notification: AppNotificationItem; unreadCount: number }> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(
      `${getApiBaseUrl()}/notifications/${encodeURIComponent(notificationId)}/read`,
      {
        method: "PATCH",
        headers: authJsonHeaders(token),
      }
    );
    return parseApiResponse(res);
  });
};

export const markAllNotificationsReadApi = async (
  token: string
): Promise<{ updatedCount: number; unreadCount: number }> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(`${getApiBaseUrl()}/notifications/read-all`, {
      method: "PATCH",
      headers: authJsonHeaders(token),
    });
    return parseApiResponse(res);
  });
};

export const getUnreadNotificationCountApi = async (
  token: string
): Promise<{ unreadCount: number }> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(`${getApiBaseUrl()}/notifications/unread-count`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });
    return parseApiResponse<{ unreadCount: number }>(res);
  });
};

export const getNotificationByIdApi = async (
  token: string,
  notificationId: string
): Promise<{ notification: AppNotificationItem; unreadCount: number }> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(
      `${getApiBaseUrl()}/notifications/${encodeURIComponent(notificationId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      }
    );
    return parseApiResponse(res);
  });
};

export const deleteNotificationApi = async (
  token: string,
  notificationId: string
): Promise<{ deleted: boolean; notificationId: string; unreadCount: number }> => {
  return wrapNetworkCall(async () => {
    const res = await fetch(
      `${getApiBaseUrl()}/notifications/${encodeURIComponent(notificationId)}`,
      {
        method: "DELETE",
        headers: authJsonHeaders(token),
      }
    );
    return parseApiResponse(res);
  });
};
