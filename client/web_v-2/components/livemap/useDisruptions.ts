"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchDisruptions } from "@/lib/api/disruptions";
import type { Disruption } from "@/lib/types/api";

const POLL_MS = 60_000;

export interface DisruptionsState {
  items: Disruption[];
  status: "loading" | "ready" | "error";
  /** True when the last refresh failed but earlier data is still shown. */
  stale: boolean;
  updatedAt: number | null;
  refetch: () => void;
}

const sevRank: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1, unknown: 0 };

function sortItems(items: Disruption[]): Disruption[] {
  return [...items].sort(
    (a, b) =>
      Number(b.status === "active") - Number(a.status === "active") ||
      (sevRank[b.severity] ?? 0) - (sevRank[a.severity] ?? 0) ||
      new Date(b.started_at).getTime() - new Date(a.started_at).getTime(),
  );
}

/** Public active + monitoring disruptions. Polls; a failed refresh keeps the last data on screen. */
export function useDisruptions(): DisruptionsState {
  const [items, setItems] = useState<Disruption[]>([]);
  const [status, setStatus] = useState<DisruptionsState["status"]>("loading");
  const [stale, setStale] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const hasData = useRef(false);
  const seq = useRef(0);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    const id = ++seq.current;
    try {
      const [active, monitoring] = await Promise.all([
        fetchDisruptions({ status: "active", limit: 100 }),
        fetchDisruptions({ status: "monitoring", limit: 100 }),
      ]);
      if (!mounted.current || id !== seq.current) return;
      hasData.current = true;
      setItems(sortItems([...active.data, ...monitoring.data]));
      setStatus("ready");
      setStale(false);
      setUpdatedAt(Date.now());
    } catch {
      if (!mounted.current || id !== seq.current) return;
      if (hasData.current) setStale(true);
      else setStatus("error");
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    const first = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, POLL_MS);
    return () => {
      mounted.current = false;
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [load]);

  const refetch = useCallback(() => {
    if (!hasData.current) setStatus("loading");
    void load();
  }, [load]);

  return { items, status, stale, updatedAt, refetch };
}
