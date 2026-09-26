"use client";

/**
 * Start/Stop/Reset buttons for the server-side GPS simulation engine
 * (server/src/modules/simulation) — the dashboard replacement for manually
 * running server/scripts/simulate_gps.py from a terminal. Admin-only, same
 * gate as the routes themselves (requireRole("admin")); rendered next to
 * TripRoutePanel's "Re-route" button since both act on the same trip.
 */

import { useCallback, useEffect, useState } from "react";
import {
  fetchSimulationStatus,
  resetSimulation,
  startSimulation,
  stopSimulation,
  type SimulationStatus,
} from "@/lib/api/simulation";
import { useAuthStore } from "@/store/authStore";
import { IconPlay } from "@/components/marketing/icons";

const POLL_MS = 3000;

export function SimulationControl({
  tripId,
  onReset,
}: {
  tripId: number;
  /** Called after a successful reset — lets the map refetch the (now-empty) trail. */
  onReset?: () => void;
}) {
  const role = useAuthStore((s) => s.user?.role);
  const [status, setStatus] = useState<SimulationStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await fetchSimulationStatus(tripId));
    } catch {
      // Status polling failing silently is fine — the buttons below still
      // work off their own responses, this is just the live indicator.
    }
  }, [tripId]);

  useEffect(() => {
    if (role !== "admin") return;
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [role, refresh]);

  if (role !== "admin") return null;

  const run = async (action: () => Promise<SimulationStatus>) => {
    setBusy(true);
    setError(null);
    try {
      setStatus(await action());
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Simulation action failed.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const running = status?.running ?? false;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        onClick={() => run(() => startSimulation(tripId))}
        disabled={busy || running}
        className="flex items-center gap-1.5 rounded-full bg-teal-600 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <IconPlay className="h-3.5 w-3.5" />
        Start sim
      </button>
      <button
        onClick={() => run(() => stopSimulation(tripId))}
        disabled={busy || !running}
        className="rounded-full bg-white px-3 py-1.5 text-[12px] font-medium text-neutral-500 ring-1 ring-neutral-200 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Stop
      </button>
      <button
        onClick={() => run(() => resetSimulation(tripId)).then((ok) => ok && onReset?.())}
        disabled={busy}
        className="rounded-full bg-white px-3 py-1.5 text-[12px] font-medium text-neutral-500 ring-1 ring-neutral-200 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Reset
      </button>

      {status && (
        <span className="text-[11.5px] text-neutral-400">
          {running
            ? `running · ${status.ping_count ?? 0} pings${status.fail_count ? ` · ${status.fail_count} failed` : ""} · ${status.current_index ?? 0}/${status.total_points ?? 0}`
            : "stopped"}
        </span>
      )}
      {error && <span className="text-[11.5px] text-red-600">{error}</span>}
    </div>
  );
}
