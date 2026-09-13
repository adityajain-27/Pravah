"use client";

import { useEffect, useState } from "react";
import { fetchTrips } from "@/lib/api/dispatch";
import type { Trip } from "@/lib/types/api";

/** Active trips = assigned | in_transit | delayed (excludes delivered). */
const ACTIVE_STATUSES = new Set(["assigned", "in_transit", "delayed"]);

export function useActiveTrips(pollMs = 30_000) {
  const [trips, setTrips] = useState<Trip[]>([]);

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

  return trips;
}
