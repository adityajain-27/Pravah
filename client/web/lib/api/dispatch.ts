"use client";

// Dispatch: everything the assign flow needs, in one place. All four
// endpoints are real and already mounted (server/src/routes/index.js) —
// nothing here is mocked.
//
//   GET  /shipments?status=pending   what there is to move
//   GET  /vehicles?status=available  what can move it
//   GET  /users                      who can drive it (filtered to drivers)
//   POST /deliveries                 the assignment itself
//
// POST /deliveries is what makes the trip appear on the driver's phone:
// deliveries.service.js#createTrip computes the route, then
// notifyDriverOfAssignment pushes "trip:assigned" to that driver's
// user:<id> socket room and sends an FCM notification.

import { http } from "@/lib/api/http";
import type { Shipment, Trip, TripReroute, UserSummary, Vehicle } from "@/lib/types/api";

export async function fetchPendingShipments(): Promise<Shipment[]> {
  const { data } = await http.paginated<Shipment[]>("/shipments?status=pending&limit=100");
  return data;
}

export async function fetchAvailableVehicles(): Promise<Vehicle[]> {
  const { data } = await http.paginated<Vehicle[]>("/vehicles?status=available&limit=100");
  return data;
}

// There's no ?role= filter on GET /users (user.validation.js#listQuerySchema
// takes page/limit only), so filter client-side. limit maxes out at 100
// server-side, which is well past the demo fleet's size.
export async function fetchDrivers(): Promise<UserSummary[]> {
  const { data } = await http.paginated<UserSummary[]>("/users?limit=100");
  return data.filter((u) => u.role === "driver");
}

export async function fetchTrips(): Promise<Trip[]> {
  const { data } = await http.paginated<Trip[]>("/deliveries?limit=50");
  return data;
}

export type AssignTripInput = {
  shipment_id: number;
  vehicle_id: number;
  driver_id: string;
  /** ISO string. Omitted entirely means "depart now". */
  scheduled_departure_at?: string;
};

export function assignTrip(input: AssignTripInput): Promise<Trip> {
  return http.post<Trip>("/deliveries", input);
}

// For a trip whose planned_route_geom never got persisted — both router/
// and the pgRouting fallback can fail in the same window (network hiccup,
// or the fallback's own road_nodes import gap), leaving the trip stuck
// with no route until this re-runs the same computation server-side.
export function retryTripRoute(tripId: number): Promise<Trip> {
  return http.post<Trip>(`/deliveries/${tripId}/retry-route`);
}

// Most-recent-first reroute ledger for a trip — the old-vs-new path overlay
// on RouteMapView/CommandMapView reads this instead of only ever comparing
// against trip.planned_route_geom, which is stale after a second reroute.
export function fetchTripReroutes(tripId: number): Promise<TripReroute[]> {
  return http.get<TripReroute[]>(`/deliveries/${tripId}/reroutes`);
}

export function fetchTrip(tripId: number): Promise<Trip> {
  return http.get<Trip>(`/deliveries/${tripId}`);
}

/** Permanent delete; frees the vehicle and shipment the trip was holding. */
export function deleteTrip(tripId: number): Promise<unknown> {
  return http.del(`/deliveries/${tripId}`);
}
