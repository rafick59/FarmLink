import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { liveEventsUrl, type AppNotification } from "../../api/notificationsApi";
import { useAuthStore } from "../../store/authStore";

const RETRY_MS = [2_000, 5_000, 10_000, 30_000];

/**
 * Live events from the farm server (WebSocket): a new notification refreshes the
 * bell, the tasks and the calendar at once. Reconnects by itself (WiFi cuts).
 * Returns the last notification received, for the on-screen message.
 */
export function useLiveEvents(): AppNotification | null {
  const token = useAuthStore((state) => state.accessToken);
  const queryClient = useQueryClient();
  const [latest, setLatest] = useState<AppNotification | null>(null);

  useEffect(() => {
    if (!token) return undefined;
    let socket: WebSocket | null = null;
    let attempt = 0;
    let timer: number | undefined;
    let closed = false;

    const open = () => {
      socket = new WebSocket(liveEventsUrl(token));
      socket.onopen = () => {
        attempt = 0;
      };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as { type?: string; notification?: AppNotification };
          if (message.type === "notification.created" && message.notification) {
            setLatest(message.notification);
            void queryClient.invalidateQueries({ queryKey: ["notifications"] });
            void queryClient.invalidateQueries({ queryKey: ["tasks"] });
            void queryClient.invalidateQueries({ queryKey: ["calendar"] });
            window.dispatchEvent(new CustomEvent("farmpulse:notification", { detail: message.notification }));
          }
        } catch {
          // Other live events (positions, measures) are not for the bell.
        }
      };
      socket.onclose = () => {
        if (closed) return;
        timer = window.setTimeout(open, RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]);
        attempt += 1;
      };
    };
    open();
    return () => {
      closed = true;
      window.clearTimeout(timer);
      socket?.close();
    };
  }, [token, queryClient]);

  return latest;
}
