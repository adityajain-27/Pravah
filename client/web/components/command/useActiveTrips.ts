"use client";

import { useEffect, useState } from "react";
import { fetchTrips } from "@/lib/api/dispatch";
import { useDashboardStore } from "@/store/dashboardStore";
import type { Trip } from "@/lib/types/api";

/** Active trips = assigned | in_transit | delayed (excludes delivered). */
const ACTIVE_STATUSES = new Set(["assigned", "in_transit", "delayed"]);

export function useActiveTrips(pollMs = 30_000) {
  const [trips, setTrips] = useState<Trip[]>([]);

  // A finished reroute batch (ws.emitter.js#emitRerouteBatchComplete) means
  // some subset of these trips just got a new current_route_geom — without
  // this, Command Center kept showing a rerouted truck's stale path for up
  // to pollMs (30s) after the toast/DB already reflected the new one.
  const rerouteToastCount = useDashboardStore((s) => s.rerouteToasts.length);

  useEffect(() => {
    let alive = true;

    const load = async () => {
      try {
        const all = await fetchTrips();
        if (alive) setTrips(all.filter((t) => ACTIVE_STATUSES.has(t.status)));
      } catch {
        // Silently ignore — command map still shows hazards/road layers.
      }
    };

    load();
    const timer = setInterval(load, pollMs);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [pollMs]);

  // Skips the very first render (count starts at 0, nothing to react to
  // yet) — only re-fetches when a NEW toast is pushed. Deferred via
  // setTimeout, same pattern as dispatch/page.tsx and TripRoutePanel.tsx's
  // load() effect: fetchTrips() sets state, and calling that synchronously
  // inside an effect body cascades a render (react-hooks/set-state-in-effect).
  useEffect(() => {
    if (rerouteToastCount === 0) return;
    let alive = true;
    const t = setTimeout(() => {
      fetchTrips()
        .then((all) => {
          if (alive) setTrips(all.filter((t) => ACTIVE_STATUSES.has(t.status)));
        })
        .catch(() => {});
    }, 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [rerouteToastCount]);

  return trips;
}
