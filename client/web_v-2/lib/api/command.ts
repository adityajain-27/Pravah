"use client";

import { http } from "@/lib/api/http";
import type { Trip } from "@/lib/types/api";

/** In-transit trips (server filters: GET /deliveries?status=in_transit). Scoped to the caller's role server-side. */
export async function fetchInTransitTrips(limit = 100): Promise<Trip[]> {
  const { data } = await http.paginated<Trip[]>(`/deliveries?status=in_transit&limit=${limit}`);
  return data;
}
