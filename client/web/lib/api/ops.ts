"use client";

// Operational plumbing that existed server-side with no UI: the signed-in
// user's notification inbox, a reporter's trust score, and the GPS trail for
// a trip.

import { http } from "@/lib/api/http";
import type { GpsPingRow, NotificationRow, UserReliability } from "@/lib/types/api";

export async function fetchMyNotifications(limit = 30): Promise<NotificationRow[]> {
  const { data } = await http.paginated<NotificationRow[]>(`/notifications/me?limit=${limit}`);
  return data;
}

export function markNotificationRead(id: number): Promise<unknown> {
  return http.patch(`/notifications/${id}/read`);
}

/**
 * The Beta-prior trust score behind a reporter — alpha/(alpha+beta), already
 * divided server-side. This is what the confidence engine weights a
 * field_report by, so showing it next to a pending report is the difference
 * between "someone said so" and "someone with a 91% track record said so".
 *
 * districtScope applies: an officer gets 404, not 403, for a user outside
 * their district.
 */
export function fetchUserReliability(userId: string): Promise<UserReliability> {
  return http.get<UserReliability>(`/users/${userId}/reliability`);
}

/** Ordered ts ASC server-side, so the result is already a drawable trail. */
export function fetchTripGpsHistory(tripId: number, limit = 500): Promise<GpsPingRow[]> {
  return http.get<GpsPingRow[]>(`/gps/trips/${tripId}/history?limit=${limit}`);
}

export interface SchedulerJobTelemetry {
  job_id: string;
  description: string;
  interval_minutes: number | null;
  run_count: number;
  scheduled_run_count: number;
  manual_run_count: number;
  last_run_at: string | null;
  last_trigger: string | null;
  last_status: "never_run" | "success" | "error" | string;
  last_result: Record<string, unknown> | null;
  last_error: string | null;
  next_run_at: string | null;
}

export interface SchedulerStatusResponse {
  master_scheduler_state: "ON" | "OFF";
  enabled: boolean;
  checked_at: string;
  sachet_ingestion?: SchedulerJobTelemetry;
  all_jobs: Record<string, SchedulerJobTelemetry>;
}

const DIRECT_AI_CANDIDATES = [
  process.env.NEXT_PUBLIC_AI_SERVER_URL?.replace(/\/$/, ""),
  "http://localhost:8001",
  "http://localhost:8000",
].filter(Boolean) as string[];

async function callSchedulerEndpoint(
  action: "status" | "on" | "off",
  method: "GET" | "POST",
): Promise<SchedulerStatusResponse> {
  // 1. Try direct FastAPI ai_server endpoints first (local dev default)
  for (const base of DIRECT_AI_CANDIDATES) {
    try {
      const res = await fetch(`${base}/analysis/scheduler/${action}`, {
        method,
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        if (json && typeof json.master_scheduler_state === "string") {
          return json as SchedulerStatusResponse;
        }
      }
    } catch {
      // Try next candidate
    }
  }
  // 2. Fall back to Node backend proxy (/api/v1/scheduler/...)
  if (method === "GET") {
    return http.get<SchedulerStatusResponse>(`/scheduler/${action}`);
  }
  return http.post<SchedulerStatusResponse>(`/scheduler/${action}`);
}

export function fetchSchedulerStatus(): Promise<SchedulerStatusResponse> {
  return callSchedulerEndpoint("status", "GET");
}

export function toggleMasterScheduler(enabled: boolean): Promise<SchedulerStatusResponse> {
  return callSchedulerEndpoint(enabled ? "on" : "off", "POST");
}

