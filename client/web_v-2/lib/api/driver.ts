"use client";

// Driver-facing wrappers. All real endpoints (server/src/modules):
//   GET   /deliveries            scoped server-side to the caller's own trips
//   PATCH /deliveries/:id/status driver (own trip) or admin
//   GET   /vehicles/me           driver only
//   POST  /gps/pings/batch       driver or admin, max 500 pings per request
// POST /deliveries/:id/retry-route is NOT open to drivers (dispatch roles only).

import { http } from "@/lib/api/http";
import type { Trip, TripStatus, Vehicle } from "@/lib/types/api";

export async function fetchMyTrips(): Promise<Trip[]> {
  const { data } = await http.paginated<Trip[]>("/deliveries?limit=100");
  return data;
}

export function fetchMyVehicle(): Promise<Vehicle> {
  return http.get<Vehicle>("/vehicles/me");
}

export function patchTripStatus(tripId: number, status: TripStatus): Promise<Trip> {
  return http.patch<Trip>(`/deliveries/${tripId}/status`, { status });
}

export type PingInput = {
  vehicle_id: number;
  trip_id: number;
  /** ISO timestamp of when the position was recorded. */
  ts: string;
  lat: number;
  lng: number;
  speed_kmh?: number;
  event_type?: "moving";
};

export const MAX_PINGS_PER_BATCH = 500;

export function sendPingBatch(pings: PingInput[]): Promise<unknown> {
  return http.post("/gps/pings/batch", { pings: pings.slice(0, MAX_PINGS_PER_BATCH) });
}
