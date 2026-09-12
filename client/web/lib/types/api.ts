// Types mirroring the REAL Express + Prisma backend (server/src/prisma/schema.prisma).
// Every field here is one that actually exists on a real response. No
// fields have been invented — where the backend doesn't return something
// yet (e.g. a district name on a disruption), it's simply not in this file.

export type Severity = "unknown" | "low" | "medium" | "high" | "critical";

export type DisruptionOrReportType =
  | "landslide" | "flood" | "road_damage" | "bridge_damage"
  | "congestion" | "road_blockage" | "traffic_disruption" | "other";

export type DisruptionStatus = "active" | "monitoring" | "resolved";
export type FieldReportStatus = "pending" | "confirmed" | "rejected";

export type AlertType = "blocked_road" | "high_risk" | "delay" | "district_cutoff";
export type AlertSeverity = "info" | "warning" | "critical" | "emergency";

import type { Role } from "@/lib/roles";

/** GeoJSON as returned by ST_AsGeoJSON — a Point for most disruptions/alerts. */
export type GeoJsonGeometry = {
  type: "Point" | "Polygon" | "LineString" | "MultiPolygon" | "MultiLineString";
  coordinates: number[] | number[][] | number[][][];
};

export function pointCoords(geom: GeoJsonGeometry | null | undefined): { lat: number; lon: number } | null {
  if (!geom || geom.type !== "Point") return null;
  const [lon, lat] = geom.coordinates as number[];
  return { lat, lon };
}

// GET/PATCH /disruptions — server/src/modules/incidents
export type Disruption = {
  disruption_id: number;
  type: DisruptionOrReportType;
  severity: Severity;
  status: DisruptionStatus;
  geom: GeoJsonGeometry | null;
  zone_id: number | null;
  confidence: number | null; // 0.00 - 1.00
  confidence_breakdown?: Record<string, unknown>;
  affected_segment_ids: string[];
  started_at: string;
  expected_clear_at: string | null;
  resolved_at: string | null;
};

// GET /disruptions/:id -> getDisruptionWithEvidence
export type DisruptionEvidence = {
  evidence_id: number;
  source_type: string;
  supports: boolean;
  captured_at: string;
  reporter_id: string | null;
  reporter_role?: string | null;
};

export type DisruptionDetail = Disruption & { evidence?: DisruptionEvidence[] };

// GET /disruptions/:id/impact
export type DisruptionImpact = {
  affected_segment_ids: string[];
  [key: string]: unknown;
};

// GET /alerts — server/src/modules/alerts
export type Alert = {
  alert_id: number;
  type: AlertType;
  severity: AlertSeverity;
  disruption_id: number | null;
  trip_id: number | null;
  zone_id: number | null;
  geom: GeoJsonGeometry | null;
  created_at: string;
};

// GET/PATCH /field-reports — server/src/modules/field-reports
// (citizen/officer submitted; this is the real two-stage verification model)
export type FieldReport = {
  report_id: string;
  client_report_id: string;
  reporter_id: string | null;
  geom: GeoJsonGeometry | null;
  snapped_segment_id: string | null;
  gps_accuracy_m: number | null;
  snap_distance_m: number | null;
  type: DisruptionOrReportType;
  severity: Severity;
  photo_keys: string[];
  captured_at: string;
  status: FieldReportStatus;
  created_at: string;
};

// GET /vehicles — server/src/modules/vehicles
// Column names are the schema's own (reg_no / type), not license_plate /
// vehicle_type: those were invented for the old FastAPI mock, so every
// consumer was silently falling back to the raw vehicle_id.
export type Driver = { user_id: string; name: string; phone: string | null; role: Role };
export type VehicleType = "truck" | "mini_truck" | "pickup" | "motorcycle" | "boat" | "other";
export type VehicleStatus = "available" | "on_trip" | "maintenance" | "offline";

export type Vehicle = {
  vehicle_id: number;
  reg_no: string;
  type: VehicleType;
  gvw_tonnes?: string | number | null;
  height_m?: string | number | null;
  width_m?: string | number | null;
  device_id?: string | null;
  status: VehicleStatus;
  current_driver_id?: string | null;
  current_driver?: Driver | null;
};

// GET /users — server/src/modules/users (user.repository.js#PUBLIC_SELECT).
// admin/state_officer/district_officer only; district-scoped.
export type UserSummary = {
  user_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  role: Role;
  district_id: number | null;
  is_verified: boolean;
};

// GET /shipments — server/src/modules/shipments
// shipment.service.js#present turns the PostGIS Points into { lat, lng }.
export type CommodityType =
  | "medicine" | "essential_food" | "fuel" | "agri_perishable" | "construction" | "general";
export type RoutePriority = "emergency" | "essential" | "general";
export type ShipmentStatus = "pending" | "assigned" | "in_transit" | "delivered" | "cancelled";

export type LatLng = { lat: number; lng: number };

export type Shipment = {
  shipment_id: number;
  commodity_type: CommodityType;
  priority: RoutePriority | null;
  quantity: number | null;
  status: ShipmentStatus;
  origin: LatLng | null;
  dest: LatLng | null;
};

// GET/POST /deliveries (also mounted at /trips) — server/src/modules/deliveries
// Field-for-field what deliveries.service.js#present returns.
export type TripStatus = "assigned" | "in_transit" | "delayed" | "delivered";

export type Trip = {
  trip_id: number;
  shipment_id: number | null;
  vehicle_id: number;
  driver_id: string;
  status: TripStatus;
  scheduled_departure_at: string | null;
  eta: string | null;
  eta_p90: string | null;
  actual_arrived_at?: string | null;
  planned_segment_ids: string[] | null;
  planned_route_geom: GeoJsonGeometry | null;
  current_route_geom: GeoJsonGeometry | null;
  origin_name: string | null;
  destination_name: string | null;
  origin: LatLng | null;
  destination: LatLng | null;
  distance_km: number | null;
  // deliveries.repository.js#TRIP_INCLUDE — `shipment: true` plus vehicle
  // (with its current_driver) and the assigned driver.
  vehicle?: { vehicle_id: number; reg_no: string; type: string; status?: string } | null;
  shipment?: {
    shipment_id: number;
    commodity_type: CommodityType;
    priority: RoutePriority | null;
    status: ShipmentStatus;
  } | null;
  driver?: Driver | null;
};

// Socket.IO "gps:update" payload — server/src/modules/gps
export type GpsPing = {
  ping_id?: string;
  trip_id: number;
  vehicle_id?: string;
  lat: number;
  lon: number;
  speed_kmh?: number | null;
  recorded_at: string;
};

// Socket.IO "notification:new" payload
export type Notification = {
  notification_id: string;
  user_id: string;
  title: string;
  body: string;
  created_at: string;
  [key: string]: unknown;
};

export type PaginatedMeta = { page: number; limit: number; total: number; pages: number; hasNext: boolean };
