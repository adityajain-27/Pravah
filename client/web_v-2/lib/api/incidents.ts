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
import type { Disruption, DisruptionDetail, DisruptionImpact, EvidenceSourceType } from "@/lib/types/api";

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

// Truck rerouting now runs in the BACKGROUND after this call returns
// (incidents.service.js#createDisruptionAndRerouteTrucks) — the disruption
// itself and the road-speed reduction are already committed by the time
// this response lands, but no truck has necessarily rerouted yet.
// rerouting is always "in_progress" here; completion (with per-truck
// results) arrives later over the "disruption:rerouted" WS event, see
// the realtime store (S0b).
export interface CreateDisruptionResponse {
  disruption: Disruption;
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
  osrm_webhook: unknown;
  rerouting: "in_progress";
}

// "disruption:rerouted" WS payload — emitted once by
// ws.emitter.js#emitRerouteBatchComplete when the background reroute batch
// for a disruption finishes, whether it ran off a manual map-click or an
// auto-reroute (field report / SACHET / IMD crossing into "impassable").
export interface RerouteBatchResult {
  disruption_id: number;
  rerouted_trucks_count: number;
  total_trucks_evaluated: number;
  rerouted_trucks: Array<{
    trip_id: number;
    vehicle_id: number | null;
    reg_no?: string;
    status: "rerouted" | "failed" | "skipped";
    // For "rerouted": a human-readable "<Disruption type> disruption
    // blocking the previous route" (incidents.service.js). For "failed"/
    // "skipped": the failure reason. Same field, different origin.
    reason?: string;
    distance_km?: number | null;
    duration_minutes?: number | null;
  }>;
}

export function createDisruption(payload: CreateDisruptionPayload): Promise<CreateDisruptionResponse> {
  return http.post<CreateDisruptionResponse>("/disruptions", payload);
}
