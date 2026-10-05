"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchDisruptions } from "@/lib/api/disruptions";
import { fetchRoadSegments } from "@/lib/api/network";
import { lineCoords, pointCoords } from "@/lib/geo";
import type { Disruption, RoadSegment } from "@/lib/types/api";
import { SEGMENT_CAP } from "@/lib/map/useSegments";

// North East India. Coarse zoom: the server simplifies geometry below zoom 13.
export const NER = { minLon: 88, minLat: 21.5, maxLon: 97.6, maxLat: 29.6 };
const ZOOM = 6;
const SCALE = 100; // viewBox units per degree of latitude
const K = Math.cos((25.5 * Math.PI) / 180);
export const VIEW_W = Math.round((NER.maxLon - NER.minLon) * K * SCALE);
export const VIEW_H = Math.round((NER.maxLat - NER.minLat) * SCALE);

const MAJOR = new Set(["motorway", "trunk", "primary", "motorway_link", "trunk_link"]);

export interface WeavePoint {
  id: number;
  x: number;
  y: number;
  disruption: Disruption;
}

export interface WeaveData {
  /** SVG path data, one string per thread class. */
  minor: string;
  major: string;
  /** Segments carrying a non-open status, drawn separately with their status style. */
  flagged: { id: string; d: string; status: NonNullable<RoadSegment["status"]> }[];
  points: WeavePoint[];
  segmentCount: number;
  truncated: boolean;
  disruptionsOk: boolean;
}

export type WeaveState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: WeaveData };

function project(lat: number, lon: number): [number, number] {
  return [(lon - NER.minLon) * K * SCALE, (NER.maxLat - lat) * SCALE];
}

function toPath(coords: [number, number][]): string {
  let d = "";
  let lx = Infinity;
  let ly = Infinity;
  coords.forEach(([lat, lon], i) => {
    const [x, y] = project(lat, lon);
    const last = i === coords.length - 1;
    // Drop points closer than ~1.2 units: invisible at this scale, large saving on path length.
    if (i > 0 && !last && Math.abs(x - lx) + Math.abs(y - ly) < 1.2) return;
    d += `${i === 0 || d === "" ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    lx = x;
    ly = y;
  });
  return d;
}

function build(segments: RoadSegment[], disruptions: Disruption[] | null): WeaveData {
  let minor = "";
  let major = "";
  const flagged: WeaveData["flagged"] = [];
  for (const s of segments) {
    const coords = lineCoords(s.geom);
    if (!coords) continue;
    const d = toPath(coords);
    if (s.status && s.status !== "open") flagged.push({ id: s.segment_id, d, status: s.status });
    else if (s.highway && MAJOR.has(s.highway)) major += d;
    else minor += d;
  }
  const points: WeavePoint[] = [];
  for (const dis of disruptions ?? []) {
    const p = pointCoords(dis.geom_centroid) ?? pointCoords(dis.geom);
    if (!p) continue;
    const [x, y] = project(p.lat, p.lon);
    if (x < 0 || y < 0 || x > VIEW_W || y > VIEW_H) continue;
    points.push({ id: dis.disruption_id, x, y, disruption: dis });
  }
  return {
    minor,
    major,
    flagged,
    points,
    segmentCount: segments.length,
    truncated: segments.length >= SEGMENT_CAP,
    disruptionsOk: disruptions !== null,
  };
}

/** Real public data only. If roads fail, the state is "error": nothing is invented. */
export function useNetworkWeave(): { state: WeaveState; retry: () => void } {
  const [state, setState] = useState<WeaveState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    let alive = true;
    (async () => {
      const [roads, dis] = await Promise.allSettled([
        fetchRoadSegments({ min_lon: NER.minLon, min_lat: NER.minLat, max_lon: NER.maxLon, max_lat: NER.maxLat }, ZOOM, ctrl.signal),
        fetchDisruptions({ status: "active", limit: 100 }),
      ]);
      if (!alive) return;
      if (roads.status === "rejected") {
        setState({ status: "error" });
        return;
      }
      setState({
        status: "ready",
        data: build(roads.value, dis.status === "fulfilled" ? dis.value.data : null),
      });
    })();
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  return { state, retry };
}
