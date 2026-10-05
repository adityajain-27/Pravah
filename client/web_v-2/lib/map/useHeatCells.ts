"use client";

import { useCallback } from "react";
import { fetchRiskHeatmap } from "@/lib/api/network";
import type { Bbox } from "@/lib/geo";
import type { RiskHeatmapCell, RiskHorizon, RiskType } from "@/lib/types/api";
import { LruCache } from "./lru";
import { useBboxQuery } from "./useBboxQuery";

const heatCache = new LruCache<RiskHeatmapCell[]>(20, 120_000);

export function useHeatCells(bbox: Bbox | null, riskType: RiskType, horizon: RiskHorizon) {
  const fetcher = useCallback(
    (b: Bbox, signal: AbortSignal) =>
      fetchRiskHeatmap(b, { riskType, horizon, signal }),
    [riskType, horizon],
  );
  return useBboxQuery({ bbox, variant: `${riskType}|${horizon}`, fetcher, cache: heatCache });
}
