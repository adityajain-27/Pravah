"use client";

import { http } from "@/lib/api/http";
import { toQuery } from "@/lib/api/disruptions";
import type { DisruptionOrReportType, FieldReport, FieldReportStatus, Paginated, Severity } from "@/lib/types/api";

export type FieldReportListParams = {
  status?: FieldReportStatus;
  type?: DisruptionOrReportType;
  page?: number;
  limit?: number;
};

/** Officer-only (admin / state_officer / district_officer); other roles get 403. */
export function fetchFieldReports(params: FieldReportListParams = {}): Promise<Paginated<FieldReport[]>> {
  return http.paginated<FieldReport[]>(`/field-reports${toQuery(params)}`);
}

export function setFieldReportStatus(id: number, status: "confirmed" | "rejected"): Promise<unknown> {
  return http.patch(`/field-reports/${id}/status`, { status });
}

export type CreateFieldReportInput = {
  /** Device-generated idempotency key (uuid). */
  client_report_id: string;
  lon: number;
  lat: number;
  gps_accuracy_m?: number;
  type: Exclude<DisruptionOrReportType, "road_blockage" | "traffic_disruption" | "other">;
  severity: Exclude<Severity, "unknown">;
  photo_keys?: string[];
  note?: string;
  /** ISO time; server accepts at most 7 days past / 1 hour future. */
  captured_at: string;
};

export function createFieldReport(input: CreateFieldReportInput): Promise<FieldReport> {
  return http.post<FieldReport>("/field-reports", input);
}
