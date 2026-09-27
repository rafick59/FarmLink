import { axiosClient } from "./axiosClient";

export type AppNotification = {
  id: string;
  farm_id: string | null;
  kind: string;
  data: Record<string, unknown>;
  link: string | null;
  read_at: string | null;
  created_at: string;
};

export type NotificationInbox = { items: AppNotification[]; unread_count: number };

export type NotificationSettings = {
  enabled: boolean;
  members: { user_id: string; name: string; role: string; enabled: boolean }[];
};

export async function getNotifications(): Promise<NotificationInbox> {
  const { data } = await axiosClient.get<NotificationInbox>("/me/notifications", { params: { limit: 50 } });
  return data;
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await axiosClient.post(`/me/notifications/${notificationId}/read`);
}

export async function markAllNotificationsRead(): Promise<void> {
  await axiosClient.post("/me/notifications/read-all");
}

export async function getNotificationSettings(farmId: string): Promise<NotificationSettings> {
  const { data } = await axiosClient.get<NotificationSettings>(`/farms/${farmId}/notification-settings`);
  return data;
}

export async function setFarmNotifications(farmId: string, enabled: boolean): Promise<void> {
  await axiosClient.put(`/farms/${farmId}/notification-settings`, { enabled });
}

export async function setMemberNotifications(farmId: string, userId: string, enabled: boolean): Promise<void> {
  await axiosClient.put(`/farms/${farmId}/members/${userId}/notifications`, { enabled });
}

/** WebSocket address of the live events, next to the API (works behind nginx too). */
export function liveEventsUrl(token: string): string {
  const apiBase = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api/v1";
  const url = new URL(apiBase, window.location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/ws/v1/events";
  url.search = `?token=${encodeURIComponent(token)}`;
  return url.toString();
}

/** Key for Web Push; null while phone notifications are off on the server. */
export async function getPushPublicKey(): Promise<string | null> {
  const { data } = await axiosClient.get<{ key: string | null }>("/push/public-key");
  return data.key;
}

export async function savePushSubscription(subscription: PushSubscriptionJSON, language: string): Promise<void> {
  await axiosClient.post("/me/push-subscriptions", { ...subscription, language });
}

export async function removePushSubscription(endpoint: string): Promise<void> {
  await axiosClient.post("/me/push-subscriptions/remove", { endpoint });
}
