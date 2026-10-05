"use client";

// Logistics slice wrappers that the older per-page modules (dispatch.ts,
// fleet.ts, shipments.ts) do not cover: server pagination + filters, shipment
// cancel, vehicle status, single-trip read, and a cancellable router call.
// Routes verified against server/src/modules/{shipments,vehicles,deliveries,
// routing,gps}/*.routes.js.

import { http } from "@/lib/api/http";
import { ROUTER_URL } from "@/lib/config";
import type {
  CommodityType,
  GpsPingRow,
  GeoJsonGeometry,
  PaginatedMeta,
  RoutePriority,
  Shipment,
  ShipmentStatus,
  Trip,
  TripStatus,
  Vehicle,
  VehicleStatus,
  VehicleType,
} from "@/lib/types/api";

export type Page<T> = { data: T[]; meta: PaginatedMeta };

function qs(params: Record<string, string | number | undefined | null>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : "";
}

// ---- shipments ----------------------------------------------------------
export type ShipmentQuery = {
  page: number;
  limit: number;
  status?: ShipmentStatus;
  commodity_type?: CommodityType;
  priority?: RoutePriority;
};

export function listShipments(q: ShipmentQuery): Promise<Page<Shipment>> {
  return http.paginated<Shipment[]>(`/shipments${qs(q)}`);
}

/** PATCH /shipments/:id/cancel — logistician, district_officer, admin. 409 if already delivered/cancelled. */
export function cancelShipment(id: number): Promise<Shipment> {
  return http.patch<Shipment>(`/shipments/${id}/cancel`);
}

// ---- vehicles -----------------------------------------------------------
export type VehicleQuery = { page: number; limit: number; status?: VehicleStatus; type?: VehicleType };

export function listVehicles(q: VehicleQuery): Promise<Page<Vehicle>> {
  return http.paginated<Vehicle[]>(`/vehicles${qs(q)}`);
}

/** PATCH /vehicles/:id/status — admin, logistician. */
export function setVehicleStatus(id: number, status: VehicleStatus): Promise<Vehicle> {
  return http.patch<Vehicle>(`/vehicles/${id}/status`, { status });
}

// ---- trips --------------------------------------------------------------
export type TripQuery = { page: number; limit: number; status?: TripStatus };

export function listTrips(q: TripQuery): Promise<Page<Trip>> {
  return http.paginated<Trip[]>(`/deliveries${qs(q)}`);
}

export type TripDetail = Trip & {
  latest_gps_ping?: { id: string; ts: string; speed_kmh: number | null; /** ST_AsGeoJSON text, not parsed by the server for this field. */ geom?: GeoJsonGeometry | string | null } | null;
};

export function getTrip(id: number): Promise<TripDetail> {
  return http.get<TripDetail>(`/deliveries/${id}`);
}

export type { GpsPingRow };

// ---- route planner ------------------------------------------------------
export type RiskSummary = {
  max_risk_score: number | null;
  high_risk_segments: number;
  medium_risk_segments: number;
  risk_label: "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";
  scored_segments: number;
};

export type RouterRoute = {
  distance: number; // metres
  duration: number; // seconds
  geometry: { type: "LineString"; coordinates: [number, number][] };
  risk_summary?: RiskSummary;
};

export class RouterError extends Error {
  status: number;
  /** OSRM code when present, e.g. NoRoute / NoSegment. */
  osrmCode: string | null;
  constructor(status: number, message: string, osrmCode: string | null) {
    super(message);
    this.name = "RouterError";
    this.status = status;
    this.osrmCode = osrmCode;
  }
}

/**
 * Risk-annotated alternatives from the FastAPI router. Same request as
 * lib/api/router.ts#fetchRoute but cancellable and typed (that helper has no
 * AbortSignal and the router can take several seconds when cold).
 */
export async function fetchRouteAlternatives(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  signal?: AbortSignal,
): Promise<RouterRoute[]> {
  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  const url = `${ROUTER_URL}/route?coordinates=${coords}&overview=full&geometries=geojson&alternatives=true`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let code: string | null = null;
    try {
      const parsed = JSON.parse(text) as { detail?: unknown; code?: string };
      const inner = typeof parsed.detail === "string" ? (JSON.parse(parsed.detail) as { code?: string }) : null;
      code = inner?.code ?? parsed.code ?? null;
    } catch {
      /* body was not JSON */
    }
    throw new RouterError(res.status, `Router responded ${res.status}`, code);
  }
  const data = (await res.json()) as { routes?: RouterRoute[] };
  return data.routes ?? [];
}

export type VehicleRouteCheck = {
  request_id: number;
  engine: "osrm" | "pgrouting";
  distance_km: number | null;
  duration_s: number | null;
  geometry: GeoJsonGeometry | null;
  /** "NO_SAFE_ROUTE" when every option still crosses a confirmed blockage. */
  warning: string | null;
  blocked_segments: string[];
};

/** POST /routes — the server's own vehicle-aware check (height/weight/bridge limits). Any authenticated role. */
export function checkRouteForVehicle(input: {
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  vehicle_id: number;
  priority?: RoutePriority;
}): Promise<VehicleRouteCheck> {
  return http.post<VehicleRouteCheck>("/routes", input);
}
