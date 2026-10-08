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
  text?: string;
  coordinates?: [number, number]; // [lon, lat]
  lat?: number;
  lon?: number;
  type?: string;
  severity?: string;
  title?: string;
  description?: string;
  buffer_km?: number;
  buffer_m?: number;
  speed_factor?: number;
}

export interface CreateDisruptionResponse {
  disruption: any;
  corridor?: {
    highway_ref?: string | null;
    landmark_a?: { name: string; lat: number; lon: number; provider?: string } | null;
    landmark_b?: { name: string; lat: number; lon: number; provider?: string } | null;
    resolution_mode?: string;
    span_start?: { lat: number; lon: number };
    span_end?: { lat: number; lon: number };
  };
  snapped_road?: {
    snapped: boolean;
    snapped_segment_id?: string;
    segment_name?: string;
    snap_distance_m?: number;
    snapped_point?: { lon: number; lat: number };
    original_point?: { lon: number; lat: number };
  };
  buffer_km?: number;
  impacted_segments_count: number;
  impacted_nodes_count: number;
  impacted_segment_ids: string[];
  speed_reduction?: {
    target_speed_kmh?: number | null;
    target_rate?: number | null;
    speed_multiplier?: number | null;
    rate_multiplier?: number | null;
    description?: string;
  };
  osrm_webhook: {
    sent: boolean;
    customized?: boolean;
    synced_segments_count: number;
    response: any;
  };
  pipeline_logs?: string[];
  rerouting: "in_progress";
}

export interface DeleteDisruptionResponse {
  deleted_disruption_id: number;
  restored_segment_ids: string[];
  restored_segments_count: number;
  osrm_webhook: {
    sent: boolean;
    customized?: boolean;
    synced_segments_count: number;
    response: any;
  };
  pipeline_logs?: string[];
}

export interface DeleteAllDisruptionsResponse {
  deleted_disruptions_count: number;
  restored_segments_count: number;
  osrm_webhook: {
    sent: boolean;
    customized?: boolean;
    synced_segments_count: number;
    response: any;
  };
  pipeline_logs?: string[];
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

export async function createDisruption(payload: CreateDisruptionPayload): Promise<CreateDisruptionResponse> {
  const res = await http.post<CreateDisruptionResponse>("/disruptions", payload);
  if (res?.pipeline_logs?.length) {
    for (const line of res.pipeline_logs) {
      console.log(line);
    }
  }
  return res;
}

export async function deleteDisruption(id: number): Promise<DeleteDisruptionResponse> {
  const res = await http.del<DeleteDisruptionResponse>(`/disruptions/${id}`);
  if (res?.pipeline_logs?.length) {
    for (const line of res.pipeline_logs) {
      console.log(line);
    }
  }
  return res;
}

export async function deleteAllDisruptions(): Promise<DeleteAllDisruptionsResponse> {
  const res = await http.del<DeleteAllDisruptionsResponse>("/disruptions");
  if (res?.pipeline_logs?.length) {
    for (const line of res.pipeline_logs) {
      console.log(line);
    }
  }
  return res;
}
