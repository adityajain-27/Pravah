"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Minimal fetch hook. Refetches when `deps` change or reload() is called, and
 * keeps the last good data visible when a refetch fails or is in flight.
 */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [reloadN, setReloadN] = useState(0);
  const key = `${JSON.stringify(deps)}#${reloadN}`;
  const [res, setRes] = useState<{ key: string; data: T | null; error: unknown }>({ key: "", data: null, error: null });
  const fnRef = useRef(fn);
  useEffect(() => { fnRef.current = fn; });

  useEffect(() => {
    let cancelled = false;
    fnRef.current().then(
      (d) => { if (!cancelled) setRes({ key, data: d, error: null }); },
      (e) => { if (!cancelled) setRes((p) => ({ key, data: p.data, error: e })); },
    );
    return () => { cancelled = true; };
  }, [key]);

  return {
    data: res.data,
    error: res.key === key ? res.error : null,
    loading: res.key !== key,
    reload: () => setReloadN((n) => n + 1),
  };
}
