"use client";

// The confidence engine's read/write surface — the part schema.prisma calls
// "THE DEMO" and which nothing in this app was calling.
//
//   GET  /disruptions/:id          disruption + full evidence ledger
//   GET  /disruptions/:id/impact   which live trips run over its segments
//   POST /disruptions/:id/evidence an officer's own supporting/contradicting call
//
// Adding evidence re-runs incidents.confidence.js server-side, which can move
// the confidence number AND the affected segments' status up or down the
// ladder — so callers should refetch the disruption after posting.

import { http } from "@/lib/api/http";
import type { DisruptionDetail, DisruptionImpact, EvidenceSourceType } from "@/lib/types/api";

export function fetchDisruptionDetail(id: number): Promise<DisruptionDetail> {
  return http.get<DisruptionDetail>(`/disruptions/${id}`);
}

export function fetchDisruptionImpact(id: number): Promise<DisruptionImpact> {
  return http.get<DisruptionImpact>(`/disruptions/${id}/impact`);
}

/**
 * reporter_id is deliberately NOT a parameter — incidents.service.js sets it
 * from the authenticated user, so nobody can attribute their evidence to
 * someone else. captured_at defaults to now() server-side.
 *
 * Rejected with 409 if the disruption is already resolved.
 */
export function addDisruptionEvidence(
  id: number,
  body: { source_type: EvidenceSourceType; supports: boolean; captured_at?: string },
): Promise<unknown> {
  return http.post(`/disruptions/${id}/evidence`, body);
}

export interface CreateDisruptionPayload {
  coordinates?: [number, number]; // [lon, lat]
  lat?: number;
  lon?: number;
  type: string;
  severity?: string;
  title?: string;
  description?: string;
  buffer_km?: number;
  buffer_m?: number;
  speed_factor?: number;
}

export interface CreateDisruptionResponse {
  disruption: any;
  snapped_road?: {
    snapped: boolean;
    snapped_segment_id?: string;
    segment_name?: string;
    snap_distance_m?: number;
    snapped_point?: { lon: number; lat: number };
    original_point?: { lon: number; lat: number };
  };
  buffer_km: number;
  impacted_segments_count: number;
  impacted_nodes_count: number;
  impacted_segment_ids: string[];
  osrm_webhook: any;
  rerouted_trucks_count: number;
  rerouted_trucks: any[];
}

export function createDisruption(payload: CreateDisruptionPayload): Promise<CreateDisruptionResponse> {
  return http.post<CreateDisruptionResponse>("/disruptions", payload);
}
