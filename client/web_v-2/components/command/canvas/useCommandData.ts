"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDisruptionsStore } from "../disruptionsStore";
import { fetchInTransitTrips } from "@/lib/api/command";
import type { Disruption, Trip } from "@/lib/types/api";
import { errorKind } from "./errors";
import type { ErrorKind } from "@/components/ui/error-state";

const POLL_MS = 60_000;

export type Feed<T> = {
  data: T;
  loading: boolean;
  error: ErrorKind | null;
  updatedAt: number | null;
  reload: () => void;
};

/** Polls a loader; keeps the last good data visible when a refresh fails. */
function useFeed<T>(load: () => Promise<T>, initial: T, nudge: unknown): Feed<T> {
  const [state, setState] = useState<{ data: T; loading: boolean; error: ErrorKind | null; updatedAt: number | null }>({
    data: initial,
    loading: true,
    error: null,
    updatedAt: null,
  });
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const run = useCallback(async () => {
    try {
      const data = await loadRef.current();
      if (alive.current) setState({ data, loading: false, error: null, updatedAt: Date.now() });
    } catch (e) {
      if (alive.current) setState((s) => ({ ...s, loading: false, error: errorKind(e) }));
    }
  }, []);

  useEffect(() => {
    void run();
    const id = window.setInterval(() => void run(), POLL_MS);
    return () => window.clearInterval(id);
  }, [run, nudge]);

  return { ...state, reload: () => void run() };
}

/** Non-resolved disruptions. The API scopes by role server-side; nothing is filtered by role here. */
export function useDisruptionsFeed(): Feed<Disruption[]> {
  const { data, loading, error, updatedAt, reload } = useDisruptionsStore();
  const open = useMemo(() => data.filter((d) => d.status !== "resolved"), [data]);
  return useMemo(
    () => ({ data: open, loading, error: error ? errorKind(error) : null, updatedAt, reload }),
    [open, loading, error, updatedAt, reload],
  );
}

/** Trips currently moving. */
export function useActiveTrips(): Feed<Trip[]> {
  return useFeed(
    async () => (await fetchInTransitTrips()).filter((t) => t.status === "in_transit"),
    [] as Trip[],
    null,
  );
}
