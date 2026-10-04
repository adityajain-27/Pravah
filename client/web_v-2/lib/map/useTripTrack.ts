"use client";

import { useEffect, useRef, useState } from "react";
import { getSocket, joinTrip, leaveTrip } from "@/lib/socket";
import { useAuthStore } from "@/store/authStore";
import type { GpsPing } from "@/lib/types/api";
import { pointCoords } from "@/lib/geo";
import { approxMeters, bearing } from "./geometry";

export const STALE_AFTER_MS = 2 * 60 * 1000;

export interface TripTrack {
  /** Latest reported position, Leaflet order. */
  position: [number, number] | null;
  /** Degrees clockwise from north, derived from the last two distinct pings. */
  heading: number | null;
  speedKmh: number | null;
  /** Epoch ms of the last ping's ts (falls back to receipt time). */
  lastPingAt: number | null;
  /** No ping for more than 2 minutes (re-evaluated every 15 s). */
  stale: boolean;
  connected: boolean;
}

type Snap = Omit<TripTrack, "stale" | "connected">;
const EMPTY: Snap = { position: null, heading: null, speedKmh: null, lastPingAt: null };

/** Joins the trip room and follows `gps:update`. Pass null to stay idle. */
export function useTripTrack(tripId: number | string | null): TripTrack {
  const token = useAuthStore((s) => s.accessToken);
  const [snap, setSnap] = useState<Snap>(EMPTY);
  const [connected, setConnected] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const prev = useRef<[number, number] | null>(null);
  const headingRef = useRef<number | null>(null);

  useEffect(() => {
    if (tripId === null || !token) return;
    prev.current = null;
    headingRef.current = null;
    const socket = getSocket(token);
    const want = String(tripId);

    const onPing = (p: GpsPing) => {
      if (p.trip_id == null || String(p.trip_id) !== want) return;
      const pc = pointCoords(p.geom);
      if (!pc || !Number.isFinite(pc.lat) || !Number.isFinite(pc.lon)) return;
      const pos: [number, number] = [pc.lat, pc.lon];
      const at = Date.parse(p.ts);
      const last = prev.current;
      if (last && approxMeters(last, pos) > 5) headingRef.current = bearing(last, pos);
      prev.current = pos;
      setSnap({
        position: pos,
        heading: headingRef.current,
        speedKmh: p.speed_kmh ?? null,
        lastPingAt: Number.isFinite(at) ? at : Date.now(),
      });
    };
    const onConnect = () => {
      setConnected(true);
      joinTrip(tripId);
    };
    const onDisconnect = () => setConnected(false);

    socket.on("gps:update", onPing);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    if (socket.connected) onConnect();
    else joinTrip(tripId); // buffered by socket.io until the connection opens

    return () => {
      socket.off("gps:update", onPing);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      leaveTrip(tripId);
      setSnap(EMPTY);
      setConnected(false);
    };
  }, [tripId, token]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  const stale = snap.lastPingAt !== null && now - snap.lastPingAt > STALE_AFTER_MS;
  return { ...snap, stale, connected };
}
