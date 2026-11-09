"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchAccessibility } from "@/lib/api/network";
import { fetchRadar, fetchWeather, type RadarFrame, type WeatherNow, type WeatherPoint } from "@/lib/api/weather";
import type { DistrictAccessibility } from "@/lib/types/api";

type Async<T> = { data: T; loading: boolean; error: string | null; updatedAt: number | null };

/** Re-runs `load` every `everyMs` while `enabled`; keeps the last good data on a failed refresh. */
function usePolled<T>(enabled: boolean, initial: T, load: (signal: AbortSignal) => Promise<T>, everyMs: number, deps: unknown[]) {
  const [state, setState] = useState<Async<T>>({ data: initial, loading: false, error: null, updatedAt: null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableLoad = useCallback(load, deps);
  useEffect(() => {
    if (!enabled) return;
    const ctl = new AbortController();
    let alive = true;
    const run = async () => {
      setState((s) => ({ ...s, loading: true }));
      try {
        const data = await stableLoad(ctl.signal);
        if (alive) setState({ data, loading: false, error: null, updatedAt: Date.now() });
      } catch (e) {
        if (alive && !ctl.signal.aborted) setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : "Failed to load" }));
      }
    };
    const first = setTimeout(run, 0);
    const timer = setInterval(run, everyMs);
    return () => {
      alive = false;
      ctl.abort();
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [enabled, everyMs, stableLoad]);
  return state;
}

const EMPTY_DISTRICTS: DistrictAccessibility[] = [];
const EMPTY_WEATHER: WeatherNow[] = [];

/** District accessibility from the PRAVAH backend (HQ coordinates, band, cut-off, supply gaps). */
export function useDistricts(enabled: boolean) {
  const s = usePolled(enabled, EMPTY_DISTRICTS, () => fetchAccessibility({ limit: 200 }), 5 * 60_000, []);
  const placed = useMemo(() => s.data.filter((d) => d.hq && Number.isFinite(d.hq.lat) && Number.isFinite(d.hq.lon)), [s.data]);
  return { ...s, districts: s.data, placed };
}

/**
 * Weather at the district HQs the backend gave us. No coordinates are typed in here:
 * if the districts endpoint is empty, so is the weather layer, and the UI says so.
 */
export function useWeather(enabled: boolean, districts: DistrictAccessibility[]) {
  const points: WeatherPoint[] = useMemo(
    () => districts.filter((d) => d.hq).map((d) => ({ id: d.district_id, lat: d.hq!.lat, lon: d.hq!.lon })),
    [districts],
  );
  const key = points.map((p) => p.id).join(",");
  const s = usePolled(enabled && points.length > 0, EMPTY_WEATHER, (signal) => fetchWeather(points, signal), 10 * 60_000, [key]);
  const byId = useMemo(() => new Map(s.data.map((w) => [String(w.id), w])), [s.data]);
  return { ...s, weather: s.data, byId, pointCount: points.length };
}

export type RadarState = {
  host: string | null;
  frames: RadarFrame[];
  idx: number;
  playing: boolean;
  loading: boolean;
  error: string | null;
  setIdx: (i: number) => void;
  setPlaying: (p: boolean) => void;
};

/** RainViewer frames, auto-playing like a weather loop; stops on the latest frame when paused. */
export function useRadar(enabled: boolean): RadarState {
  const s = usePolled(enabled, { host: null as string | null, frames: [] as RadarFrame[] }, (signal) => fetchRadar(signal), 5 * 60_000, []);
  const frames = useMemo(() => s.data.frames.slice(-12), [s.data.frames]);
  const lastPast = useMemo(() => {
    let k = 0;
    frames.forEach((f, i) => { if (!f.nowcast) k = i; });
    return k;
  }, [frames]);
  const [idxState, setIdxState] = useState<number | null>(null);
  const [playing, setPlaying] = useState(true);
  const idx = Math.min(idxState ?? lastPast, Math.max(frames.length - 1, 0));
  useEffect(() => {
    if (!enabled || !playing || frames.length < 2) return;
    const t = setInterval(() => setIdxState((cur) => ((cur ?? lastPast) + 1) % frames.length), 900);
    return () => clearInterval(t);
  }, [enabled, playing, frames.length, lastPast]);

  return {
    host: s.data.host,
    frames,
    idx,
    playing,
    loading: s.loading,
    error: s.error,
    setIdx: (i) => { setPlaying(false); setIdxState(i); },
    setPlaying: (p) => { setPlaying(p); if (p && idxState === null) setIdxState(0); },
  };
}