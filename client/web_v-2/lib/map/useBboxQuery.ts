"use client";

import { useCallback, useEffect, useState } from "react";
import { bboxKey, type Bbox } from "@/lib/geo";
import type { LruCache } from "./lru";

export type QueryStatus = "idle" | "loading" | "ready" | "error";

type State<T> = { key: string | null; data: T[]; error: Error | null };

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

/**
 * Shared engine for map fetches: 300 ms debounce (0 on cache hit), AbortController
 * cancel of the in-flight request, LRU cache keyed by bbox + variant, previous
 * data kept while loading. `status` is derived (loaded key vs wanted key), so no
 * synchronous setState happens in effects.
 */
export function useBboxQuery<T>(opts: {
  bbox: Bbox | null;
  variant: string;
  fetcher: (bbox: Bbox, signal: AbortSignal) => Promise<T[]>;
  cache: LruCache<T[]>;
  debounceMs?: number;
}) {
  const { bbox, variant, fetcher, cache, debounceMs = 300 } = opts;
  const key = bbox ? `${bboxKey(bbox)}|${variant}` : null;
  const minLon = bbox?.min_lon;
  const minLat = bbox?.min_lat;
  const maxLon = bbox?.max_lon;
  const maxLat = bbox?.max_lat;

  const [state, setState] = useState<State<T>>({ key: null, data: [], error: null });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (key === null || minLon === undefined || minLat === undefined || maxLon === undefined || maxLat === undefined) return;
    const box: Bbox = { min_lon: minLon, min_lat: minLat, max_lon: maxLon, max_lat: maxLat };
    const ctrl = new AbortController();
    const cached = cache.get(key);
    const timer = setTimeout(
      () => {
        if (cached) {
          setState({ key, data: cached, error: null });
          return;
        }
        fetcher(box, ctrl.signal)
          .then((rows) => {
            if (ctrl.signal.aborted) return;
            cache.set(key, rows);
            setState({ key, data: rows, error: null });
          })
          .catch((e: unknown) => {
            if (ctrl.signal.aborted || isAbort(e)) return;
            setState((prev) => ({ key, data: prev.data, error: e instanceof Error ? e : new Error(String(e)) }));
          });
      },
      cached ? 0 : debounceMs,
    );
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [key, nonce, minLon, minLat, maxLon, maxLat, fetcher, cache, debounceMs]);

  const refetch = useCallback(() => {
    if (key) cache.delete(key);
    setNonce((n) => n + 1);
  }, [key, cache]);

  let status: QueryStatus;
  if (key === null) status = "idle";
  else if (state.key === key) status = state.error ? "error" : "ready";
  else status = "loading";

  return { data: state.data, status, error: status === "error" ? state.error : null, refetch };
}
