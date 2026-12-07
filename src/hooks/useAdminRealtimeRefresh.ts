"use client";

import { useEffect, useRef } from "react";
import {
  subscribeAdminRealtime,
  type RealtimeEventName,
} from "@/lib/socketClient";

export function useAdminRealtimeRefresh(
  events: readonly RealtimeEventName[] | "all",
  onRefresh: (event: string, payload: unknown) => void,
  delayMs = 220,
  enabled = true
): void {
  const refreshRef = useRef(onRefresh);
  useEffect(() => {
    refreshRef.current = onRefresh;
  }, [onRefresh]);

  const eventsKey = events === "all" ? "all" : events.join(",");

  useEffect(() => {
    if (!enabled) return;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let lastEvent = "";
    let lastPayload: unknown = undefined;

    const eventList =
      eventsKey === "all"
        ? ("all" as const)
        : (eventsKey.split(",") as RealtimeEventName[]);

    const unsubscribe = subscribeAdminRealtime(eventList, (event, payload) => {
      lastEvent = event;
      lastPayload = payload;
      if (timerId !== null) {
        clearTimeout(timerId);
      }
      timerId = setTimeout(() => {
        timerId = null;
        refreshRef.current(lastEvent, lastPayload);
      }, delayMs);
    });

    return () => {
      if (timerId !== null) {
        clearTimeout(timerId);
      }
      unsubscribe();
    };
  }, [eventsKey, delayMs, enabled]);
}
