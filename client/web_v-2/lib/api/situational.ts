"use client";

import { http } from "@/lib/api/http";

// Both endpoints answer 501 NOT_IMPLEMENTED today (server has no nightly
// connectivity / accessibility worker yet). Callers treat ApiError.status 501
// as the "coming soon" state. The payload shape is unknown, hence `unknown`.
export function fetchConnectivity(): Promise<unknown> {
  return http.get<unknown>("/situational-awareness/connectivity");
}

export function fetchAccessibility(): Promise<unknown> {
  return http.get<unknown>("/situational-awareness/accessibility");
}
