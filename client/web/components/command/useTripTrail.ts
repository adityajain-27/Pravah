"use client";

// Where the truck has ACTUALLY been on a trip, from GPS pings.
//
// Two sources, combined:
//   1. GET /gps/trips/:tripId/history — the durable trail, ordered ts ASC
//      server-side, so it's already drawable without sorting.
//   2. the "gps:update" socket event — appended live, but ONLY after
//      joinTrip(). The server puts a client in the trip:<id> room on the
//      "trip:join" event and nowhere else, so without that emit this hook
//      silently receives nothing at all.
//
// Both the history GET and the room are FLEET_VIEWERS-or-driver
// (gps.routes.js), so a citizen/pwd account gets a 403 here — treated as
// "no trail", not an error worth surfacing over the route.

import { useEffect, useState } from "react";
import { fetchTripGpsHistory } from "@/lib/api/ops";
import { getSocket, joinTrip, leaveTrip } from "@/lib/socket";
import { useAuthStore } from "@/store/authStore";
import { pointCoords, type GpsPingRow } from "@/lib/types/api";

type Trail = {
  points: [number, number][];
  lastPingAt: string | null;
  lastSpeedKmh: number | null;
  loading: boolean;
};

const EMPTY: Trail = { points: [], lastPingAt: null, lastSpeedKmh: null, loading: false };

/**
 * `refetchKey` — bump it (e.g. from 0 to 1) to force the history GET to run
 * again against the same tripId. Needed after a simulation reset: the
 * server has deleted every gps_pings row for this trip, but nothing about
 * `tripId` itself changed, so the effect below would never re-run on its
 * own and the map would keep showing the deleted trail until a full page
 * reload.
 */
export function useTripTrail(tripId: number | null, refetchKey: number | string = 0): Trail {
  // Tagged with the trip it belongs to so switching trips doesn't need a
  // synchronous reset inside the effect (react-hooks/set-state-in-effect) —
  // a mismatched tag is simply treated as "not loaded yet" below.
  const [loaded, setLoaded] = useState<{ tripId: number; trail: Trail } | null>(null);
  const token = useAuthStore((s) => s.accessToken);

  useEffect(() => {
    if (tripId == null) return;

    let cancelled = false;

    fetchTripGpsHistory(tripId, 500)
      .then((pings) => {
        if (cancelled) return;
        const points = pings
          .map((p) => pointCoords(p.geom))
          .filter((c): c is { lat: number; lon: number } => c != null)
          .map((c) => [c.lat, c.lon] as [number, number]);
        const last = pings[pings.length - 1];
        setLoaded({
          tripId,
          trail: {
            points,
            lastPingAt: last?.ts ?? null,
            lastSpeedKmh: last?.speed_kmh ?? null,
            loading: false,
          },
        });
      })
      .catch(() => {
        // 403 for a role that can't see fleet positions, or a trip with no
        // pings — either way there's no trail to draw.
        if (!cancelled) setLoaded({ tripId, trail: EMPTY });
      });

    return () => {
      cancelled = true;
    };
  }, [tripId, refetchKey]);

  // Live appends. Separate effect from the history fetch so a reconnect
  // doesn't re-pull 500 rows, and so the subscription's lifetime is tied to
  // the token rather than to the fetch resolving.
  useEffect(() => {
    if (tripId == null || !token) return;

    const socket = getSocket(token);
    joinTrip(tripId);

    const onPing = (ping: GpsPingRow) => {
      // The room is per-trip, but a stale room membership after a fast
      // trip switch would deliver the wrong trip's pings.
      if (ping.trip_id != null && ping.trip_id !== tripId) return;
      const c = pointCoords(ping.geom);
      if (!c) return;
      setLoaded((prev) => {
        // A ping arriving before the history GET resolved starts the trail;
        // one for a trip we're no longer showing is dropped.
        if (prev && prev.tripId !== tripId) return prev;
        const base = prev?.trail ?? EMPTY;
        return {
          tripId,
          trail: {
            ...base,
            points: [...base.points, [c.lat, c.lon]],
            lastPingAt: ping.ts,
            lastSpeedKmh: ping.speed_kmh,
          },
        };
      });
    };

    socket.on("gps:update", onPing);
    return () => {
      socket.off("gps:update", onPing);
      leaveTrip(tripId);
    };
  }, [tripId, token]);

  if (tripId == null) return EMPTY;
  // Nothing (or another trip's data) loaded yet → still loading.
  if (!loaded || loaded.tripId !== tripId) return { ...EMPTY, loading: true };
  return loaded.trail;
}
