// Which non-open road segments sit on a route. The router's route carries OSM node ids, not
// segment ids, so this is a geometric match (segment vertices within MATCH_M of the route
// line) against GET /roads/segments. It is an approximation and the UI says so.

import { fetchRoadSegments, type Bbox } from "@/lib/api/network";
import { approxMeters } from "@/lib/map/geometry";
import { lineCoords, type RoadSegment, type SegmentStatus } from "@/lib/types/api";

type Path = [number, number][];
export const MATCH_M = 60;
const WINDOW_M = 35_000;
const MAX_WINDOWS = 10;
const SEGMENT_ZOOM = 11;
const SEG_CAP = 5000;

export type FlaggedSegment = {
  id: string;
  name: string | null;
  highway: string | null;
  status: Exclude<SegmentStatus, "open">;
  path: Path;
};

export type FlagResult = { flagged: FlaggedSegment[]; truncated: boolean; partialCoverage: boolean };

function densify(path: Path, stepM = 40): Path {
  const out: Path = [];
  for (let i = 0; i < path.length; i++) {
    out.push(path[i]);
    if (i === path.length - 1) break;
    const d = approxMeters(path[i], path[i + 1]);
    const n = Math.floor(d / stepM);
    for (let k = 1; k <= n; k++) {
      const f = k / (n + 1);
      out.push([path[i][0] + (path[i + 1][0] - path[i][0]) * f, path[i][1] + (path[i + 1][1] - path[i][1]) * f]);
    }
  }
  return out;
}

function windows(path: Path): { bboxes: Bbox[]; partial: boolean } {
  const groups: Path[] = [];
  let cur: Path = [];
  let acc = 0;
  for (let i = 0; i < path.length; i++) {
    if (i > 0) acc += approxMeters(path[i - 1], path[i]);
    cur.push(path[i]);
    if (acc >= WINDOW_M) {
      groups.push(cur);
      cur = [path[i]];
      acc = 0;
    }
  }
  if (cur.length > 1) groups.push(cur);
  const partial = groups.length > MAX_WINDOWS;
  const pad = 0.01;
  const bboxes = groups.slice(0, MAX_WINDOWS).map((g) => {
    const lats = g.map((p) => p[0]);
    const lngs = g.map((p) => p[1]);
    return { min_lat: Math.min(...lats) - pad, max_lat: Math.max(...lats) + pad, min_lon: Math.min(...lngs) - pad, max_lon: Math.max(...lngs) + pad };
  });
  return { bboxes, partial };
}

const CELL = 0.0007;
const key = (la: number, ln: number) => `${Math.floor(la / CELL)}:${Math.floor(ln / CELL)}`;

export async function findFlaggedOnRoute(route: Path, signal: AbortSignal): Promise<FlagResult> {
  const { bboxes, partial } = windows(route);
  const grid = new Map<string, Path>();
  for (const p of densify(route)) {
    const k = key(p[0], p[1]);
    const cell = grid.get(k);
    if (cell) cell.push(p);
    else grid.set(k, [p]);
  }
  const near = (p: [number, number]) => {
    const ci = Math.floor(p[0] / CELL);
    const cj = Math.floor(p[1] / CELL);
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++) {
        const cell = grid.get(`${i}:${j}`);
        if (cell && cell.some((q) => approxMeters(p, q) <= MATCH_M)) return true;
      }
    return false;
  };

  const batches: RoadSegment[][] = [];
  for (let i = 0; i < bboxes.length; i += 3) {
    const part = await Promise.all(bboxes.slice(i, i + 3).map((b) => fetchRoadSegments(b, SEGMENT_ZOOM, signal)));
    batches.push(...part);
  }
  const seen = new Set<string>();
  const flagged: FlaggedSegment[] = [];
  let truncated = false;
  for (const batch of batches) {
    if (batch.length >= SEG_CAP) truncated = true;
    for (const s of batch) {
      if (!s.status || s.status === "open" || seen.has(s.segment_id)) continue;
      const path = lineCoords(s.geom);
      if (!path || !densify(path).some(near)) continue;
      seen.add(s.segment_id);
      flagged.push({ id: s.segment_id, name: s.name, highway: s.highway, status: s.status, path });
    }
  }
  const order = { impassable: 0, heavy_avoid: 1, soft_avoid: 2 } as const;
  flagged.sort((a, b) => order[a.status] - order[b.status]);
  return { flagged, truncated, partialCoverage: partial };
}
