"use client";

import { create } from "zustand";
import type { Alert } from "@/lib/types/api";

export const MAX_ALERTS = 200;

export type RealtimeStatus = "connecting" | "live" | "offline";
export type HydrationState = "idle" | "loading" | "ready" | "error";

type RealtimeState = {
  status: RealtimeStatus;
  /** Newest first, unique by alert_id, capped at MAX_ALERTS. */
  alerts: Alert[];
  unread: number;
  hydration: HydrationState;
  lastSyncedAt: number | null;
  /** Alert feed sheet visibility (opened by the bell and the command palette). */
  feedOpen: boolean;

  setStatus: (s: RealtimeStatus) => void;
  /** Adds a live alert. Returns false (and changes nothing) when alert_id is already known. */
  push: (a: Alert) => boolean;
  markAllRead: () => void;
  /** Replaces the list from the API, merging any live alerts that arrived meanwhile. */
  hydrate: (alerts: Alert[], unread: number) => void;
  /** Raises unread to at least `n` (used after refetching notifications). */
  raiseUnread: (n: number) => void;
  setHydration: (h: HydrationState) => void;
  setFeedOpen: (open: boolean) => void;
  reset: () => void;
};

const byNewest = (a: Alert, b: Alert) => Date.parse(b.created_at) - Date.parse(a.created_at);

export const useRealtimeStore = create<RealtimeState>((set, get) => ({
  status: "connecting",
  alerts: [],
  unread: 0,
  hydration: "idle",
  lastSyncedAt: null,
  feedOpen: false,

  setStatus: (status) => set({ status }),

  push: (a) => {
    if (get().alerts.some((x) => x.alert_id === a.alert_id)) return false;
    set((s) => ({ alerts: [a, ...s.alerts].slice(0, MAX_ALERTS), unread: s.unread + 1 }));
    return true;
  },

  markAllRead: () => set({ unread: 0 }),

  hydrate: (incoming, unread) =>
    set((s) => {
      const seen = new Set<number>();
      const merged = [...s.alerts, ...incoming]
        .filter((a) => (seen.has(a.alert_id) ? false : (seen.add(a.alert_id), true)))
        .sort(byNewest)
        .slice(0, MAX_ALERTS);
      return { alerts: merged, unread: Math.max(unread, s.unread), hydration: "ready", lastSyncedAt: Date.now() };
    }),

  raiseUnread: (n) => set((s) => (n > s.unread ? { unread: n } : s)),
  setHydration: (hydration) => set({ hydration }),
  setFeedOpen: (feedOpen) => set({ feedOpen }),
  reset: () => set({ status: "connecting", alerts: [], unread: 0, hydration: "idle", lastSyncedAt: null, feedOpen: false }),
}));
