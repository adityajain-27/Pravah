"use client";

// Opt-in location sharing. Nothing is read from the device until `start()` is
// called from the switch, and everything stops on `stop()`, unmount, or when
// `active` turns false (trip delivered). Samples are kept in memory and sent
// in batches (<= 500) every FLUSH_MS via POST /gps/pings/batch.

import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_PINGS_PER_BATCH, sendPingBatch, type PingInput } from "@/lib/api/driver";

export const SAMPLE_MS = 10_000;
export const FLUSH_MS = 15_000;
const BUFFER_CAP = 1000;

export type ShareState = "off" | "starting" | "on" | "denied" | "unavailable";

export function useLocationSharing(opts: { vehicleId: number | null; tripId: number | null; active: boolean }) {
  const { vehicleId, tripId, active } = opts;
  const [enabled, setEnabled] = useState(false);
  const [geoError, setGeoError] = useState<"denied" | "unavailable" | null>(null);
  const [hasFix, setHasFix] = useState(false);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [sendFailing, setSendFailing] = useState(false);
  const buffer = useRef<PingInput[]>([]);
  const lastSample = useRef(0);

  const supported = typeof navigator !== "undefined" && "geolocation" in navigator;
  const running = enabled && active && vehicleId !== null && tripId !== null;

  const flush = useCallback(async () => {
    if (buffer.current.length === 0 || !navigator.onLine) return;
    const chunk = buffer.current.slice(0, MAX_PINGS_PER_BATCH);
    try {
      await sendPingBatch(chunk);
      buffer.current = buffer.current.slice(chunk.length);
      setLastSentAt(Date.now());
      setSendFailing(false);
    } catch {
      // Keep the samples; the next tick retries. Oldest are dropped at BUFFER_CAP.
      setSendFailing(true);
    }
  }, []);

  useEffect(() => {
    if (!running || !supported) return;
    const vid = vehicleId;
    const tid = tripId;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setHasFix(true);
        setGeoError(null);
        const now = Date.now();
        if (now - lastSample.current < SAMPLE_MS) return;
        lastSample.current = now;
        const speed = pos.coords.speed;
        const ping: PingInput = {
          vehicle_id: vid,
          trip_id: tid,
          ts: new Date(pos.timestamp).toISOString(),
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          event_type: "moving",
          ...(speed !== null && Number.isFinite(speed) ? { speed_kmh: Math.min(300, Math.max(0, speed * 3.6)) } : {}),
        };
        buffer.current = [...buffer.current, ping].slice(-BUFFER_CAP);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError("denied");
          setEnabled(false);
        } else {
          setGeoError("unavailable");
        }
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 30_000 },
    );
    const timer = setInterval(() => void flush(), FLUSH_MS);
    return () => {
      navigator.geolocation.clearWatch(id);
      clearInterval(timer);
      void flush(); // best effort: send what was consented to before stopping
      setHasFix(false);
    };
  }, [running, supported, vehicleId, tripId, flush]);

  // Trip finished or changed: drop anything unsent for a trip we no longer report on.
  useEffect(() => {
    if (!active) buffer.current = [];
  }, [active]);

  const state: ShareState = !enabled ? (geoError === "denied" ? "denied" : "off") : geoError === "unavailable" ? "unavailable" : hasFix ? "on" : "starting";

  return {
    supported,
    state,
    enabled,
    setEnabled: (on: boolean) => {
      setGeoError(null);
      lastSample.current = 0;
      setEnabled(on);
    },
    lastSentAt,
    sendFailing,
    /** False when there is no vehicle or active trip to attach pings to. */
    ready: vehicleId !== null && tripId !== null && active,
  };
}
