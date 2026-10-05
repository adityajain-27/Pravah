"use client";

import { http } from "@/lib/api/http";

// Mirrors server/src/modules/situational-awareness/situational-awareness.service.js
// (shapeDistrict + getAccessibility). The http client unwraps `data`, so the
// `meta` block is not available here; counts are derived from the rows instead.

export type AccessibilityBand = "good" | "degraded" | "poor" | "isolated";

export type DistrictScore = {
  district_id: number;
  name: string;
  state_name: string | null;
  hq: { lon: number; lat: number } | null;
  baseline_duration_s: number | null;
  /** 0..1, T_base / T_current from Guwahati. null = never computed. */
  connectivity: number | null;
  /** 0..1 internal road health. null = never computed. */
  internal_connectivity: number | null;
  /** null = unknown (never computed). */
  is_cut_off: boolean | null;
  computed_at: string | null;
  /** true when computed_at is older than the server's stale threshold (90 min). */
  stale: boolean;
};

export type DistrictAccessibility = DistrictScore & {
  accessibility_index: number | null;
  band: AccessibilityBand | null;
  supply_gaps: {
    commodity_type: string;
    severity: "watch" | "shortage" | "critical";
    is_cut_off: boolean;
    stock_days_remaining: number | null;
  }[];
  supply_gap_count: number;
};

export function fetchConnectivity(): Promise<DistrictScore[]> {
  return http.get<DistrictScore[]>("/situational-awareness/connectivity");
}

export function fetchAccessibility(): Promise<DistrictAccessibility[]> {
  return http.get<DistrictAccessibility[]>("/situational-awareness/accessibility");
}
