"use client";

// The road network, risk, and situational-awareness reads. Every endpoint
// here was already live on the backend and had no consumer in this app —
// see server/src/modules/infrastructure/roads, /predictions,
// /situational-awareness, /infrastructure/bridges.
//
// The roads / predictions / situational-awareness GETs are PUBLIC (their
// routers have no requireAuth, on purpose: passability is public-safety
// information). /bridges is the exception — its router does `r.use(requireAuth)`,
// so every authenticated role can read it but anonymous callers get 401.
// The two PATCHes are officer-only — admin/state_officer/district_officer/
// pwd_engineer.

import { http } from "@/lib/api/http";
import type {
  AccessibilityBand,
  Bottleneck,
  Bridge,
  DistrictAccessibility,
  DistrictConnectivity,
  RiskHeatmapCell,
  RiskHorizon,
  RiskType,
  RoadSegment,
  RoadSegmentDetail,
  SegmentStateRow,
  SegmentStatus,
  SupplyGap,
} from "@/lib/types/api";

export type Bbox = { minLon: number; minLat: number; maxLon: number; maxLat: number };

function bboxQuery(b: Bbox) {
  return `min_lon=${b.minLon}&min_lat=${b.minLat}&max_lon=${b.maxLon}&max_lat=${b.maxLat}`;
}

/**
 * The map's own road layer. `zoom` is not cosmetic — road.repository.js
 * simplifies geometry below zoom 13 (tolerance doubles per level), which is
 * the difference between a few hundred KB and several MB per pan.
 */
export function fetchRoadSegments(bbox: Bbox, zoom: number): Promise<RoadSegment[]> {
  return http.get<RoadSegment[]>(`/roads/segments?${bboxQuery(bbox)}&zoom=${Math.round(zoom)}`);
}

/** Status/confidence only, no geometry — for refreshing colours without re-pulling lines. */
export function fetchSegmentState(bbox: Bbox): Promise<SegmentStateRow[]> {
  return http.get<SegmentStateRow[]>(`/roads/state?${bboxQuery(bbox)}`);
}

export function fetchRoadSegment(segmentId: string): Promise<RoadSegmentDetail> {
  return http.get<RoadSegmentDetail>(`/roads/segments/${segmentId}`);
}

/**
 * The officer manual override — "PWD confirms this road reopened". This is a
 * deliberately separate write path from the confidence engine's own
 * applyLadder(); both touch segment_state, and only these two are allowed to.
 */
export function updateSegmentState(
  segmentId: string,
  body: { status?: SegmentStatus; confidence?: number; predicted_risk_24h?: number },
): Promise<SegmentStateRow> {
  return http.patch<SegmentStateRow>(`/roads/segments/${segmentId}/state`, body);
}

export function fetchRiskHeatmap(
  bbox: Bbox,
  opts: { riskType?: RiskType; horizon?: RiskHorizon } = {},
): Promise<RiskHeatmapCell[]> {
  const params = new URLSearchParams(bboxQuery(bbox));
  if (opts.riskType) params.set("risk_type", opts.riskType);
  if (opts.horizon) params.set("horizon", opts.horizon);
  return http.get<RiskHeatmapCell[]>(`/predictions/heatmap?${params.toString()}`);
}

/** Admin-only manual trigger for the batch ML scoring job. */
export function refreshPredictions(horizon: RiskHorizon = "24h"): Promise<{ scored: number; horizon: string }> {
  return http.post<{ scored: number; horizon: string }>("/predictions/refresh", { horizon });
}

/**
 * Bridges = road_segments with a non-null bridge_load_rating_t. The server
 * orders by segment_id, NOT by rating, and caps limit at 100 — so "worst
 * bridges first" has to be a client-side sort (see BridgePanel).
 *
 * `max_load_rating_t` filters server-side to bridges rated at or below a
 * tonnage, which is the useful query: "what can't take a 30t truck".
 */
export async function fetchBridges(
  opts: { limit?: number; maxLoadRatingT?: number; zoneId?: number } = {},
): Promise<Bridge[]> {
  const params = new URLSearchParams({ limit: String(opts.limit ?? 100) });
  if (opts.maxLoadRatingT != null) params.set("max_load_rating_t", String(opts.maxLoadRatingT));
  if (opts.zoneId != null) params.set("zone_id", String(opts.zoneId));
  const { data } = await http.paginated<Bridge[]>(`/bridges?${params.toString()}`);
  return data;
}

export function updateBridgeRating(
  segmentId: string,
  body: { bridge_load_rating_t?: number; max_height_m?: number },
): Promise<Bridge> {
  return http.patch<Bridge>(`/bridges/${segmentId}`, body);
}

/** ok() envelope, not paginated() — this one returns a bare array. */
export function fetchSupplyGaps(): Promise<SupplyGap[]> {
  return http.get<SupplyGap[]>("/situational-awareness/supply-gaps");
}

export function fetchBottlenecks(limit = 20): Promise<Bottleneck[]> {
  return http.get<Bottleneck[]>(`/situational-awareness/bottlenecks?limit=${limit}`);
}

/**
 * Precomputed district-level connectivity from Guwahati to district HQs.
 * Reads the `districts` table refreshed by ai_server/analysis_engine/dist_connectivity.py.
 */
export function fetchConnectivity(limit = 125): Promise<DistrictConnectivity[]> {
  return http.get<DistrictConnectivity[]>(`/situational-awareness/connectivity?limit=${limit}`);
}

/**
 * Composite accessibility scoring combining external & internal connectivity
 * along with commodity shortages for each district.
 */
export function fetchAccessibility(
  opts: {
    limit?: number;
    band?: AccessibilityBand;
    isCutOff?: boolean;
    stateName?: string;
  } = {},
): Promise<DistrictAccessibility[]> {
  const params = new URLSearchParams({ limit: String(opts.limit ?? 125) });
  if (opts.band) params.set("band", opts.band);
  if (opts.isCutOff !== undefined) params.set("is_cut_off", String(opts.isCutOff));
  if (opts.stateName) params.set("state_name", opts.stateName);
  return http.get<DistrictAccessibility[]>(`/situational-awareness/accessibility?${params.toString()}`);
}

