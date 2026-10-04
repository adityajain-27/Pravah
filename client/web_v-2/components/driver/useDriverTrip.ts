"use client";

// Data + status-change engine for /my-trip: loads the driver's own trip,
// applies optimistic status changes with rollback, and queues changes that
// cannot reach the server (see statusQueue.ts) until the network is back.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useOnline } from "@/components/ui/offline-banner";
import { useAnnounce } from "@/components/ui/live-region";
import { toast } from "@/components/ui/toast";
import { fetchMyTrips, fetchMyVehicle, patchTripStatus } from "@/lib/api/driver";
import { fetchTripReroutes } from "@/lib/api/dispatch";
import { ApiError } from "@/lib/api/http";
import { getTrip, type TripDetail } from "@/lib/api/logistics";
import { useT } from "@/lib/i18n";
import type { Trip, TripReroute, TripStatus, Vehicle } from "@/lib/types/api";
import { useAuthStore } from "@/store/authStore";
import {
  backoffMs,
  EMPTY_QUEUE,
  enqueue,
  entriesFor,
  isExpired,
  queueSnapshot,
  remove,
  subscribeQueue,
  type QueueEntry,
} from "./statusQueue";

export type LoadState = { status: "loading" | "ready" | "error"; error: unknown };

const ACTIVE: TripStatus[] = ["in_transit", "delayed", "assigned"];

/** Active trip (in_transit/delayed before assigned), else the most recently delivered one. */
export function pickTrip(trips: Trip[]): Trip | null {
  for (const s of ACTIVE) {
    const hit = trips.find((x) => x.status === s);
    if (hit) return hit;
  }
  const done = trips.filter((x) => x.status === "delivered");
  done.sort((a, b) => Date.parse(b.actual_arrived_at ?? "") - Date.parse(a.actual_arrived_at ?? "") || b.trip_id - a.trip_id);
  return done[0] ?? null;
}

/** Could not reach the server, or it is temporarily unable to answer: worth retrying later. */
export function isRetryable(e: unknown): boolean {
  if (e instanceof TypeError) return true;
  return e instanceof ApiError && [429, 502, 503, 504].includes(e.status);
}

export function useDriverTrip() {
  const t = useT("driver");
  const announce = useAnnounce();
  const online = useOnline();
  const userId = useAuthStore((s) => s.user?.user_id ?? null);

  const [load, setLoad] = useState<LoadState>({ status: "loading", error: null });
  const [refreshError, setRefreshError] = useState<unknown>(null);
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [reroutes, setReroutes] = useState<TripReroute[]>([]);
  const [sending, setSending] = useState<TripStatus | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const queue = useSyncExternalStore(subscribeQueue, queueSnapshot, () => EMPTY_QUEUE);
  const pending: QueueEntry | null = userId && trip ? (queue.find((e) => e.userId === userId && e.tripId === trip.trip_id) ?? null) : null;

  const busy = useRef(false);
  const hasData = useRef(false);
  const flushing = useRef(false);
  const attempt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const refetch = useCallback(async () => {
    try {
      const [trips, veh] = await Promise.all([fetchMyTrips(), fetchMyVehicle().catch(() => null)]);
      const picked = pickTrip(trips);
      let detail: TripDetail | null = picked;
      let rr: TripReroute[] | null = [];
      if (picked) {
        const [d, r] = await Promise.all([getTrip(picked.trip_id).catch(() => null), fetchTripReroutes(picked.trip_id).catch(() => null)]);
        detail = d ? { ...picked, ...d } : picked;
        rr = r;
      }
      // A status change is mid-flight: its own result is newer than this read.
      if (busy.current) return;
      hasData.current = true;
      setTrip(detail);
      setVehicle((v) => veh ?? v);
      setReroutes((prev) => rr ?? (prev[0]?.trip_id === picked?.trip_id ? prev : []));
      setRefreshError(null);
      setLoad({ status: "ready", error: null });
    } catch (e) {
      if (hasData.current) setRefreshError(e);
      else setLoad({ status: "error", error: e });
    }
  }, []);

  // Initial load + light polling (socket push for trips is not wired on this page).
  useEffect(() => {
    const first = setTimeout(() => void refetch(), 0);
    const poll = () => {
      if (document.visibilityState === "visible" && navigator.onLine) void refetch();
    };
    const id = setInterval(poll, 45_000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearTimeout(first);
      clearInterval(id);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [refetch]);

  const flush = useCallback(async () => {
    if (!userId || flushing.current || !navigator.onLine) return;
    flushing.current = true;
    let retry = false;
    let changed = false;
    try {
      for (const entry of entriesFor(userId)) {
        if (isExpired(entry)) {
          remove(entry);
          setNotice(t("queue.expired"));
          changed = true;
          continue;
        }
        try {
          // Idempotency: never re-apply what the server already has.
          const cur = await getTrip(entry.tripId);
          if (cur.status === entry.target) {
            remove(entry);
            changed = true;
            continue;
          }
          if (cur.status === "delivered") {
            remove(entry);
            setNotice(t("queue.rejected", { message: t("queue.alreadyDelivered") }));
            changed = true;
            continue;
          }
          await patchTripStatus(entry.tripId, entry.target);
          remove(entry);
          changed = true;
          toast({ tone: "success", toneLabel: t("tone.success"), title: t("queue.sent", { status: t(`status.${entry.target}`) }) });
          announce(t("queue.sent", { status: t(`status.${entry.target}`) }));
        } catch (e) {
          if (isRetryable(e)) {
            retry = true;
            break;
          }
          remove(entry);
          setNotice(t("queue.rejected", { message: e instanceof Error ? e.message : t("errors.unknown") }));
          changed = true;
        }
      }
    } finally {
      flushing.current = false;
    }
    if (retry) {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flushRef.current(), backoffMs(attempt.current++));
    } else {
      attempt.current = 0;
      // Something was queued while we were flushing: go again.
      if (entriesFor(userId).length > 0) timer.current = setTimeout(() => void flushRef.current(), 0);
    }
    if (changed) void refetch();
  }, [userId, t, announce, refetch]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  useEffect(() => {
    const onOnline = () => {
      attempt.current = 0;
      void flush();
    };
    window.addEventListener("online", onOnline);
    const first = setTimeout(() => void flush(), 0);
    return () => {
      window.removeEventListener("online", onOnline);
      clearTimeout(first);
      clearTimeout(timer.current);
    };
  }, [flush]);

  const changeStatus = useCallback(
    async (target: TripStatus) => {
      if (!trip || !userId || busy.current) return;
      const tripId = trip.trip_id;
      const before = trip;
      if ((pending?.target ?? trip.status) === target) return;

      const queueIt = () => {
        enqueue(userId, tripId, target);
        setTrip(before);
        announce(t("queue.announce"));
        if (navigator.onLine && !flushing.current) {
          clearTimeout(timer.current);
          timer.current = setTimeout(() => void flushRef.current(), backoffMs(attempt.current++));
        }
      };

      busy.current = true;
      setSending(target);
      try {
        // Already waiting on an older queued change, or no network: queue, do not race it.
        if (pending || flushing.current || !navigator.onLine) {
          queueIt();
          return;
        }
        setTrip({ ...trip, status: target });
        try {
          const next = await patchTripStatus(tripId, target);
          setTrip((cur) => (cur ? { ...cur, ...next, status: next.status ?? target } : cur));
          announce(t("status.changed", { status: t(`status.${target}`) }));
        } catch (e) {
          if (isRetryable(e)) {
            queueIt();
          } else {
            setTrip(before);
            const message = e instanceof Error ? e.message : t("errors.unknown");
            toast({ tone: "danger", toneLabel: t("tone.danger"), title: t("errors.statusFailed"), description: message });
            announce(`${t("errors.statusFailed")} ${message}`, "assertive");
            void refetch();
          }
        }
      } finally {
        busy.current = false;
        setSending(null);
      }
    },
    [trip, userId, pending, announce, t, refetch],
  );

  return {
    online,
    userId,
    load,
    refreshError,
    trip,
    vehicle,
    reroutes,
    sending,
    pending,
    status: (pending?.target ?? trip?.status ?? null) as TripStatus | null,
    notice,
    dismissNotice: () => setNotice(null),
    changeStatus,
    refetch,
  };
}
