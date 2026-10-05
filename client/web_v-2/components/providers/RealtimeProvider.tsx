"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { disconnectSocket, getSocket } from "@/lib/socket";
import { fetchAlerts } from "@/lib/api/alerts";
import { fetchMyNotifications } from "@/lib/api/ops";
import { useAuthStore } from "@/store/authStore";
import { useRealtimeStore } from "@/store/realtimeStore";
import { useAnnounce } from "@/components/ui/live-region";
import { useT } from "@/lib/i18n";
import type { Alert } from "@/lib/types/api";

/**
 * Loads alerts + notification inbox into the store. Never throws: failures set
 * hydration "error" so the alert sheet can show an ErrorState with retry.
 */
export async function hydrateRealtime(): Promise<void> {
  const store = useRealtimeStore.getState();
  store.setHydration("loading");
  const [alerts, notifications] = await Promise.allSettled([fetchAlerts({ limit: 50 }), fetchMyNotifications(50)]);
  if (alerts.status === "rejected") {
    useRealtimeStore.getState().setHydration("error");
    return;
  }
  // Notifications are optional: a failure there must not hide the alert list.
  const unread = notifications.status === "fulfilled" ? notifications.value.filter((n) => n.read_at == null).length : 0;
  useRealtimeStore.getState().hydrate(alerts.value.data, unread);
}

async function refreshUnreadFromInbox(): Promise<void> {
  try {
    const rows = await fetchMyNotifications(50);
    useRealtimeStore.getState().raiseUnread(rows.filter((n) => n.read_at == null).length);
  } catch {
    /* lazy refresh; the counter already moved on alert:new */
  }
}

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const authed = useAuthStore((s) => s.status === "authenticated" && !!s.accessToken);
  const announce = useAnnounce();
  const t = useT("shell");
  const tc = useT("common");
  // Latest translators without re-subscribing socket listeners on every locale change.
  const say = useRef<(a: Alert) => void>(() => {});
  useEffect(() => {
    say.current = (a) => {
      const type = a.disruption_type ? t(`alerts.disruption.${a.disruption_type}`) : t(`alerts.type.${a.type}`);
      const severity = tc(`severity.${a.severity}`);
      const msg = a.zone_name
        ? t("alerts.announce", { severity, type, zone: a.zone_name })
        : t("alerts.announceNoZone", { severity, type });
      announce(msg, a.severity === "critical" || a.severity === "emergency" ? "assertive" : "polite");
    };
  }, [t, tc, announce]);

  useEffect(() => {
    if (!authed) {
      disconnectSocket();
      useRealtimeStore.getState().reset();
      return;
    }
    const token = useAuthStore.getState().accessToken;
    if (!token) return;
    const store = useRealtimeStore.getState();
    const socket = getSocket(token);
    store.setStatus(socket.connected ? "live" : "connecting");

    const onConnect = () => useRealtimeStore.getState().setStatus("live");
    const onDown = () => useRealtimeStore.getState().setStatus("offline");
    const onAttempt = () => useRealtimeStore.getState().setStatus("connecting");
    const onAlert = (a: Alert) => {
      if (!a || typeof a.alert_id !== "number") return;
      if (useRealtimeStore.getState().push(a)) say.current(a);
    };
    const onNotification = () => {
      void refreshUnreadFromInbox();
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDown);
    socket.on("connect_error", onDown);
    socket.io.on("reconnect_attempt", onAttempt);
    socket.on("alert:new", onAlert);
    socket.on("notification:new", onNotification);

    void hydrateRealtime();

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDown);
      socket.off("connect_error", onDown);
      socket.io.off("reconnect_attempt", onAttempt);
      socket.off("alert:new", onAlert);
      socket.off("notification:new", onNotification);
    };
  }, [authed]);

  return <>{children}</>;
}
