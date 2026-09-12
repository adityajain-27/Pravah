import { apiClient } from './api';

// ── Types matching the real GET /trips response ─────────────────
// (server/src/modules/deliveries/deliveries.service.js#present — every
// field below is one that endpoint actually returns.)
export interface Trip {
  trip_id: number;
  vehicle_id: number;
  driver_id: string;
  shipment_id?: number;
  status: 'assigned' | 'in_transit' | 'delayed' | 'delivered';
  scheduled_departure_at?: string | null;
  eta?: string | null;
  eta_p90?: string | null;
  planned_segment_ids?: string[] | null;
  planned_route_geom?: { type: 'LineString'; coordinates: [number, number][] } | null;
  origin_name?: string | null;
  destination_name?: string | null;
  origin?: { lat: number; lng: number } | null;
  destination?: { lat: number; lng: number } | null;
  distance_km?: number | null;
  vehicle?: { reg_no: string; type: string; gvw_tonnes?: number } | null;
  shipment?: { commodity_type: string; priority?: string; quantity?: number } | null;
}

// ── GET trips for the current driver ───────────────────────────
// The server already scopes this to the caller: a driver only ever gets
// their own trips regardless of what's passed (deliveries.service.js#
// listTrips), so no driver_id filter is needed here.
//
// `status` is a single enum value server-side (deliveries.validation.js),
// not a comma list — passing "assigned,in_transit" 400s. So this fetches
// unfiltered and the screen splits active vs upcoming itself.
//
// Errors deliberately propagate. This used to catch everything and return
// hardcoded demo trips, which meant a 404/401/500 looked identical to a
// real empty fleet — the screen showed convincing fake data while nothing
// was actually connected to the database.
export async function getMyTrips(): Promise<Trip[]> {
  const { data } = await apiClient.get('/trips', { params: { limit: 50 } });
  const items = data?.data ?? [];
  return Array.isArray(items) ? items : [];
}

// ── GET a single trip (also includes latest_gps_ping) ───────────
export async function getTripById(id: number): Promise<Trip | null> {
  const { data } = await apiClient.get(`/trips/${id}`);
  return data?.data ?? null;
}

// ── PATCH /trips/:id/status ─────────────────────────────────────
// Driver-facing: "I'm rolling" / "I've arrived". Marking delivered
// cascades server-side (shipment -> delivered, vehicle -> available).
export async function updateTripStatus(
  id: number,
  status: Trip['status'],
): Promise<Trip> {
  const { data } = await apiClient.patch(`/trips/${id}/status`, { status });
  return data?.data;
}

// ── Display helpers ────────────────────────────────────────────

/** "Depart 06:00 today" / "Depart 06:00, 14 Sep" / "Depart now" if unscheduled. */
export function formatDeparture(trip: Trip): string {
  if (!trip.scheduled_departure_at) return 'Depart now';
  const d = new Date(trip.scheduled_departure_at);
  const time = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === new Date().toDateString()) return `Depart ${time} today`;
  const date = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `Depart ${time}, ${date}`;
}

export function formatEta(trip: Trip): string {
  const raw = trip.eta_p90 ?? trip.eta;
  if (!raw) return '--:--';
  return new Date(raw).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

export function routeLabel(trip: Trip): string {
  return `${trip.origin_name ?? 'Origin'} → ${trip.destination_name ?? 'Destination'}`;
}
