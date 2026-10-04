"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { fetchDisruptions } from "@/lib/api/disruptions";
import type { Disruption } from "@/lib/types/api";
import { useRealtimeStore } from "@/store/realtimeStore";

// ONE disruptions fetch shared by the canvas, event stream and metric strip.
// Consumers read the same snapshot; concurrent loads collapse into one request
// and alert:new-triggered refreshes are debounced (ALERT_DEBOUNCE_MS).

export const ALERT_DEBOUNCE_MS = 3000;
const POLL_MS = 60_000;
const DEDUPE_MS = 2000;

export type DisruptionsSnap = {
  /** Up to 100 disruptions, every status. */
  data: Disruption[];
  loading: boolean;
  error: unknown;
  updatedAt: number | null;
};

const INITIAL: DisruptionsSnap = { data: [], loading: true, error: null, updatedAt: null };
let snap = INITIAL;
let inflight: Promise<void> | null = null;
let lastAt = 0;
const listeners = new Set<() => void>();

function set(next: DisruptionsSnap) {
  snap = next;
  listeners.forEach((l) => l());
}

export function loadDisruptions(force = false): Promise<void> {
  if (inflight) return inflight;
  if (!force && snap.updatedAt !== null && Date.now() - lastAt < DEDUPE_MS) return Promise.resolve();
  inflight = fetchDisruptions({ limit: 100 })
    .then((res) => {
      lastAt = Date.now();
      set({ data: res.data, loading: false, error: null, updatedAt: lastAt });
    })
    .catch((e: unknown) => {
      lastAt = Date.now();
      set({ ...snap, loading: false, error: e });
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Latest realtime alert id, settled for ALERT_DEBOUNCE_MS so a burst of alerts yields one refresh. */
export function useDebouncedAlertId(): number | string | null {
  const latest = useRealtimeStore((s) => s.alerts[0]?.alert_id ?? null);
  const [settled, setSettled] = useState<number | string | null>(latest);
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(latest), ALERT_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [latest]);
  return settled;
}

export function useDisruptionsStore(): DisruptionsSnap & { reload: () => void } {
  const s = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    () => snap,
    () => INITIAL,
  );
  const alertId = useDebouncedAlertId();
  const first = useRef(true);

  useEffect(() => {
    void loadDisruptions();
    const id = window.setInterval(() => void loadDisruptions(), POLL_MS);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void loadDisruptions(true);
  }, [alertId]);

  const reload = useCallback(() => void loadDisruptions(true), []);
  return { ...s, reload };
}
