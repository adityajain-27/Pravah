"use client";

// GET /notifications/me + PATCH /notifications/:id/read. The whole fan-out
// pipeline (notification.service.js#fanOutForAlert → dispatch.worker.js →
// ws/push/sms) was already running and writing rows nobody could see on the
// web — the officer's own inbox had no UI at all.
//
// Notification has no title/body column, so the readable line has to be
// derived from the joined alert's type + severity. That's a deliberate
// backend choice (one row per channel per user), not something to work around.
//
// Note `status` is DELIVERY state (queued/sent/delivered) and read state is
// `read_at` — independent columns, so unread is read_at == null.

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchMyNotifications, markNotificationRead } from "@/lib/api/ops";
import { useDashboardStore } from "@/store/dashboardStore";
import type { AlertSeverity, AlertType, DisruptionOrReportType, NotificationRow } from "@/lib/types/api";
import { timeAgo } from "@/lib/format";
import { IconBell, IconCheck } from "@/components/marketing/icons";

const ALERT_LABEL: Record<AlertType, string> = {
  blocked_road: "Road blocked",
  high_risk: "High risk predicted",
  delay: "Delay expected",
  district_cutoff: "District cut off",
};

// Real hazard names for disruption_type — same DisruptionOrReportType enum
// used elsewhere (IntelligencePanel, EventStream). Falls back to
// ALERT_LABEL only when there's no linked disruption to describe.
const DISRUPTION_LABEL: Record<DisruptionOrReportType, string> = {
  landslide: "Landslide",
  flood: "Flood",
  road_damage: "Road damage",
  bridge_damage: "Bridge damage",
  congestion: "Congestion",
  road_blockage: "Road blocked",
  traffic_disruption: "Traffic disruption",
  other: "Disruption",
};

const SEVERITY_DOT: Record<AlertSeverity, string> = {
  info: "bg-sky-500",
  warning: "bg-amber-500",
  critical: "bg-orange-600",
  emergency: "bg-red-600",
};

const CHANNEL_LABEL: Record<NotificationRow["channel"], string> = {
  ws: "in-app",
  push: "push",
  sms: "SMS",
};

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<NotificationRow[]>([]);
  // Starts true — the first fetch is already in flight from the mount effect,
  // so the dropdown shows skeletons rather than "nothing yet" on first open.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Re-pull when a new alert arrives over the socket. The fan-out that writes
  // the notification row happens server-side on the same alert, so the socket
  // event is the cheapest signal that the inbox changed — cheaper than
  // polling /notifications/me on a timer.
  const alertCount = useDashboardStore((s) => s.alerts.length);

  // Nothing here touches state synchronously — the mount effect below calls
  // this in its own body, and a setState there cascades a render
  // (react-hooks/set-state-in-effect). So the fetch is kicked off and only its
  // resolution writes state, including clearing a previous error.
  const load = useCallback(() => {
    fetchMyNotifications(30)
      .then((r) => {
        setRows(r);
        setError(null);
        setLoading(false);
      })
      .catch((e) => {
        // A role with no notifications isn't an error; a real failure is.
        setError(e instanceof Error ? e.message : "Could not load notifications.");
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load, alertCount]);

  // Close on outside click / Escape — a dropdown over a map needs both.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const unread = rows.filter((n) => n.read_at == null);

  const markRead = async (n: NotificationRow) => {
    // Optimistic: the PATCH only stamps read_at, so there's nothing to merge
    // back and no reason to make the officer wait for a round trip.
    setRows((prev) =>
      prev.map((r) => (r.notification_id === n.notification_id ? { ...r, read_at: new Date().toISOString() } : r)),
    );
    try {
      await markNotificationRead(n.notification_id);
    } catch {
      // Put it back if the server rejected it — silently swallowing would
      // leave the badge lying about what's actually been acknowledged.
      setRows((prev) =>
        prev.map((r) => (r.notification_id === n.notification_id ? { ...r, read_at: null } : r)),
      );
    }
  };

  const markAllRead = async () => {
    // No bulk endpoint exists — this is N PATCHes, which is fine for a
    // 30-row page and doesn't warrant inventing a route.
    await Promise.allSettled(unread.map((n) => markRead(n)));
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-8 w-8 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
        aria-label={`Notifications${unread.length ? `, ${unread.length} unread` : ""}`}
      >
        <IconBell className="h-4 w-4" />
        {unread.length > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white">
            {unread.length > 9 ? "9+" : unread.length}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed right-4 top-14 z-[9999] w-[320px] overflow-hidden rounded-2xl bg-white shadow-[0_16px_48px_-16px_rgba(15,35,30,0.35)] ring-1 ring-neutral-200">
          <div className="flex items-center justify-between border-b border-neutral-100 px-3.5 py-2.5">
            <h3 className="text-[12.5px] font-semibold text-neutral-900">
              Notifications
              {unread.length > 0 && <span className="ml-1.5 text-[11px] font-medium text-red-600">{unread.length} new</span>}
            </h3>
            {unread.length > 0 && (
              <button onClick={markAllRead} className="text-[10.5px] font-medium text-teal-700 hover:underline">
                Mark all read
              </button>
            )}
          </div>

          <div className="scrollbar-thin max-h-[360px] overflow-y-auto">
            {loading && rows.length === 0 && (
              <div className="flex flex-col gap-1.5 p-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-12 animate-pulse rounded-lg bg-neutral-100" />
                ))}
              </div>
            )}
            {error && <p className="px-3.5 py-5 text-center text-[11.5px] text-red-600">{error}</p>}
            {!loading && !error && rows.length === 0 && (
              <p className="px-3.5 py-8 text-center text-[11.5px] text-neutral-400">
                Nothing yet. Alerts routed to you will show up here.
              </p>
            )}

            <ul>
              {rows.map((n) => {
                const a = n.alert;
                const isUnread = n.read_at == null;
                return (
                  <li
                    key={n.notification_id}
                    className={`flex items-start gap-2.5 border-b border-neutral-100 px-3.5 py-2.5 last:border-0 ${
                      isUnread ? "bg-teal-50/40" : ""
                    }`}
                  >
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                        a ? SEVERITY_DOT[a.severity] : "bg-neutral-300"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-medium text-neutral-900">
                        {a ? (a.disruption_type ? DISRUPTION_LABEL[a.disruption_type] : (ALERT_LABEL[a.type] ?? a.type)) : "Notification"}
                      </div>
                      <div className="mt-0.5 text-[10.5px] text-neutral-400">
                        {a?.severity && <span className="capitalize">{a.severity}</span>}
                        {a?.zone_name != null ? (
                          <span> · {a.zone_name}</span>
                        ) : (
                          a?.zone_id != null && <span> · zone {a.zone_id}</span>
                        )}
                        {a?.trip_id != null && <span> · trip {a.trip_id}</span>}
                        <span> · via {CHANNEL_LABEL[n.channel]}</span>
                      </div>
                      <div className="mt-0.5 text-[10.5px] text-neutral-400">{timeAgo(n.created_at)}</div>
                    </div>
                    {isUnread && (
                      <button
                        onClick={() => markRead(n)}
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-neutral-300 hover:bg-neutral-100 hover:text-teal-700"
                        aria-label="Mark read"
                        title="Mark read"
                      >
                        <IconCheck className="h-3 w-3" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
