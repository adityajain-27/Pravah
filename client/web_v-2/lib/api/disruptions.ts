"use client";

import { http } from "@/lib/api/http";
import type { Disruption, DisruptionOrReportType, DisruptionStatus, Paginated } from "@/lib/types/api";

export type DisruptionListParams = {
  status?: DisruptionStatus;
  type?: DisruptionOrReportType;
  zone_id?: number;
  min_confidence?: number;
  page?: number;
  limit?: number;
};

/** Public read (no auth needed). */
export function fetchDisruptions(params: DisruptionListParams = {}): Promise<Paginated<Disruption[]>> {
  return http.paginated<Disruption[]>(`/disruptions${toQuery(params)}`);
}

export function patchDisruptionStatus(id: number, status: "monitoring" | "resolved"): Promise<unknown> {
  return http.patch(`/disruptions/${id}/status`, { status });
}

export function toQuery(params: object): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}
