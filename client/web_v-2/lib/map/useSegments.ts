"use client";

import { useCallback, useMemo } from "react";
import { fetchRoadSegments } from "@/lib/api/network";
import type { Bbox } from "@/lib/geo";
import type { RoadSegment } from "@/lib/types/api";
import { LruCache } from "./lru";
import { useBboxQuery, type QueryStatus } from "./useBboxQuery";

export const SEGMENT_CAP = 5000;
const segmentCache = new LruCache<RoadSegment[]>(40, 60_000);

export interface UseSegmentsResult {
  segments: RoadSegment[];
  status: QueryStatus;
  error: Error | null;
  /** True when the server cap (5000) was hit: more segments exist than are drawn. */
  truncated: boolean;
  refetch: () => void;
}

/** Road segments for the viewport. Pass null to stay idle. `zoom` is bucketed to an integer. */
export function useSegments(bbox: Bbox | null, zoom: number): UseSegmentsResult {
  const z = Math.round(zoom);
  const fetcher = useCallback(
    (b: Bbox, signal: AbortSignal) =>
      fetchRoadSegments(b, z, signal),
    [z],
  );
  const q = useBboxQuery({ bbox, variant: `z${z}`, fetcher, cache: segmentCache });
  return useMemo(
    () => ({ segments: q.data, status: q.status, error: q.error, truncated: q.data.length >= SEGMENT_CAP, refetch: q.refetch }),
    [q.data, q.status, q.error, q.refetch],
  );
}
