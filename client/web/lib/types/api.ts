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

/**
 * LineString → Leaflet's [lat, lon][] order. GeoJSON is [lon, lat], Leaflet is
 * [lat, lon], and getting that backwards puts a route through the Indian Ocean.
 */
export function lineCoords(geom: GeoJsonGeometry | null | undefined): [number, number][] | null {
  if (!geom || geom.type !== "LineString") return null;
  const coords = geom.coordinates as number[][];
  if (!Array.isArray(coords) || coords.length < 2) return null;
  return coords.map(([lon, lat]) => [lat, lon] as [number, number]);
}

/**
 * LineString | MultiLineString → array of Leaflet [lat, lon][] polylines for
 * Type-A corridor disruptions (ST_Union of matched road_segments).
 */
export function multiLineCoords(geom: GeoJsonGeometry | null | undefined): [number, number][][] | null {
  if (!geom) return null;
  if (geom.type === "LineString") {
    const single = lineCoords(geom);
    return single ? [single] : null;
  }
  if (geom.type === "MultiLineString") {
    const lines = (geom.coordinates as number[][][])
      .filter((line) => Array.isArray(line) && line.length >= 2)
      .map((line) => line.map(([lon, lat]) => [lat, lon] as [number, number]));
    return lines.length > 0 ? lines : null;
  }
  return null;
}

/**
 * Polygon → Leaflet's outer-ring [lat, lon][] — the disruption buffer shape
 * created by incidents.repository.js#createWith1KmBuffer/createWith1KmBuffer.
 * Only the outer ring is drawn (index 0); this schema has no holed polygons.
 */
export function polygonCoords(geom: GeoJsonGeometry | null | undefined): [number, number][] | null {
  if (!geom || geom.type !== "Polygon") return null;
  const rings = geom.coordinates as number[][][];
  const outer = rings?.[0];
  if (!Array.isArray(outer) || outer.length < 3) return null;
  return outer.map(([lon, lat]) => [lat, lon] as [number, number]);
}

// GET/PATCH /disruptions — server/src/modules/incidents
export type Disruption = {
  disruption_id: number;
  type: DisruptionOrReportType;
  severity: Severity;
  status: DisruptionStatus;
  // Populated for SACHET/IMD-sourced disruptions (CAP headline/description);
  // null for map-click/manual and most field-report disruptions.
  title: string | null;
  description: string | null;
  // The real shape — a Point for report-originated disruptions, a Polygon
  // buffer for map-click/manual ones. Draw this as the affected-area
  // outline; use geom_centroid for a clickable pin.
  geom: GeoJsonGeometry | null;
  // Always a Point, server-computed via ST_Centroid(geom) — what
  // pointCoords() should be called on, never geom directly.
  geom_centroid: GeoJsonGeometry | null;
  zone_id: number | null;
  // Joined from administrative_zones — null when zone_id is null or the
  // zone lookup never resolved one (see incidents.repository.js).
  zone_name: string | null;
  confidence: number | null; // 0.00 - 1.00
  confidence_breakdown?: Record<string, unknown>;
  affected_segment_ids: string[];
  started_at: string;
  expected_clear_at: string | null;
  resolved_at: string | null;
};

// GET /disruptions/:id -> incidents.service.js#getDisruptionWithEvidence.
// That service maps each row to exactly these seven fields — there is no
// reporter_role on the response (findEvidenceForDisruption selects the
// reporter's role in SQL, but the service's map() drops it), so anything
// role-flavoured has to come from reporter_id, not from here.
export type EvidenceSourceType =
  | "field_report" | "weather" | "fleet_telemetry" | "ml_prediction" | "news";

export type DisruptionEvidence = {
  evidence_id: number;
  source_type: EvidenceSourceType;
  reporter_id: string | null;
  supports: boolean;
  /** Decimal(6,4) — arrives as a string from Prisma, not a number. */
  weight: string | number | null;
  captured_at: string;
  ingested_at: string;
};

/**
 * The keys incidents.confidence.js#computeConfidence actually writes into
 * confidence_breakdown. schema.prisma calls this column "THE DEMO" — the
 * five factor bars below are rendered straight off it. `ml_agreement`
 * appears in that column's doc comment but the engine never emits it, so
 * it's not modelled here.
 */
export type ConfidenceBreakdown = {
  authority?: number;
  reliability?: number;
  recency?: number;
  corroboration?: number;
  independent_reports?: number;
  contradicting?: number;
};

export type DisruptionDetail = Omit<Disruption, "confidence_breakdown"> & {
  confidence_breakdown?: ConfidenceBreakdown | null;
  evidence?: DisruptionEvidence[];
};

// GET /disruptions/:id/impact — incidents.service.js#getImpact.
// affected_trips comes from findAffectedTrips()'s raw SELECT, which returns
// these five columns only (no vehicle/driver join).
export type AffectedTrip = {
  trip_id: number;
  shipment_id: number | null;
  vehicle_id: number;
  driver_id: string;
  status: TripStatus;
};

export type DisruptionImpact = {
  disruption_id: number;
  affected_segment_ids: string[];
  affected_trips: AffectedTrip[];
};

// GET /alerts — server/src/modules/alerts
export type Alert = {
  alert_id: number;
  // Coarse routing/notification bucket (blocked_road/high_risk/delay/
  // district_cutoff) — NOT the hazard description. Prefer disruption_type
  // for display; fall back to this only when disruption_type is null
  // (e.g. an ML-ingested alert with no linked Disruption yet).
  type: AlertType | string;
  severity: AlertSeverity | string;
  source?: "sachet" | "model" | string;
  tag?: "sachet" | "model" | string;
  disruption_id: number | null;
  // Joined from disruptions — the actual hazard (landslide/flood/
  // road_damage/...). Null when disruption_id is null.
  disruption_type: DisruptionOrReportType | string | null;
  // Joined from disruptions or sachet alert — SACHET/IMD's headline + full CAP description,
  // and the underlying disruption's own timing. Null when disruption_id is
  // null or the source never had this level of detail (e.g. ML ingest).
  disruption_title: string | null;
  disruption_description: string | null;
  disruption_started_at: string | null;
  disruption_expected_clear_at: string | null;
  trip_id: number | null;
  zone_id: number | null;
  // Joined from administrative_zones or sachet area_desc/state
  zone_name: string | null;
  geom: GeoJsonGeometry | null;
  created_at: string;
  identifier?: string;
  headline?: string | null;
  description?: string | null;
  area_desc?: string | null;
  state?: string | null;
  effective?: string | null;
  expires?: string | null;
  expires_at?: string | null;
  certainty?: string;
  urgency?: string;
  category?: string;
  raw_severity?: string;
};

// GET/PATCH /field-reports — server/src/modules/field-reports
// (citizen/officer submitted; this is the real two-stage verification model)
//
// field-report.service.js#present() destructures `geom` OFF the row and
// replaces it with flat lon/lat numbers, so there is no GeoJSON here —
// unlike Disruption/Alert, which keep theirs. Both are null when the row
// somehow has no geometry.
//
// gps_accuracy_m / snap_distance_m are Decimal in the schema but the
// repository casts them `::float8` in SQL, so these two really are numbers
// and not the usual Decimal-as-string.
export type FieldReport = {
  report_id: number;
  client_report_id: string;
  reporter_id: string | null;
  lon: number | null;
  lat: number | null;
  snapped_segment_id: string | null;
  gps_accuracy_m: number | null;
  snap_distance_m: number | null;
  type: DisruptionOrReportType;
  severity: Severity;
  photo_keys: string[];
  captured_at: string;
  status: FieldReportStatus;
  created_at: string;
  // Present when the server SELECT includes them; all optional.
  description?: string | null;
  ai_caption?: string | null;
  incident_type?: string | null;
  highway_ref?: string | null;
  landmark_a?: string | null;
  landmark_b?: string | null;
  confidence_score?: number | null;
  review_note?: string | null;
  reviewed_at?: string | null;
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
  // Distance of current_route_geom (the post-reroute path), not the
  // original plan — null until incidents.service.js#updateTripReroute has
  // actually rerouted this trip once.
  current_distance_km: number | null;
  // deliveries.repository.js#TRIP_INCLUDE — `shipment: true` plus vehicle
  // (with its current_driver) and the assigned driver. No `select` on the
  // vehicle include, so every Vehicle scalar comes back, not just these.
  vehicle?: {
    vehicle_id: number;
    reg_no: string;
    type: string;
    status?: string;
    gvw_tonnes?: string | number | null;
    height_m?: string | number | null;
    width_m?: string | number | null;
  } | null;
  shipment?: {
    shipment_id: number;
    commodity_type: CommodityType;
    priority: RoutePriority | null;
    status: ShipmentStatus;
  } | null;
  driver?: Driver | null;
};

// GET /deliveries/:id/reroutes -> incidents.service.js#getTripReroutes.
// One row per reroute, most recent first — the true immediately-prior path
// for a trip that's been rerouted more than once, since Trip.current_route_geom
// only ever holds the LATEST reroute (it's overwritten in place).
export type TripReroute = {
  reroute_id: number;
  trip_id: number;
  disruption_id: number | null;
  previous_route_geom: GeoJsonGeometry | null;
  new_route_geom: GeoJsonGeometry | null;
  previous_distance_km: number | null;
  new_distance_km: number | null;
  // null on a trip's first-ever reroute — no duration was ever stored for
  // the original dispatch-time plan (only eta, which isn't the raw number).
  previous_duration_s: number | null;
  new_duration_s: number | null;
  reason: string | null;
  created_at: string;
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

// ---------------------------------------------------------------------------
// Road network + risk + situational awareness
//
// Everything below was already served by the backend but had no type and no
// consumer in this app. The three read endpoints (/roads, /predictions,
// /situational-awareness) are all PUBLIC — their routers deliberately have
// no requireAuth, because passability is public-safety information.
// ---------------------------------------------------------------------------

/** schema.prisma enum SegmentStatus, in declaration (best → worst) order. */
export type SegmentStatus = "open" | "soft_avoid" | "heavy_avoid" | "impassable";

export const SEGMENT_STATUS_ORDER: SegmentStatus[] = [
  "open", "soft_avoid", "heavy_avoid", "impassable",
];

/**
 * GET /roads/segments?min_lon&min_lat&max_lon&max_lat&zoom — road.repository.js
 * LIMITs to 5000 rows and runs ST_SimplifyPreserveTopology below zoom 13, so
 * a state-wide box is safe to request. `status` is null for any segment with
 * no segment_state row at all (most of the network — that table is only
 * written when something disrupts a segment or an officer overrides it).
 */
export type RoadSegment = {
  segment_id: string; // BigInt, stringified server-side
  name: string | null;
  highway: string | null;
  geom: GeoJsonGeometry | null; // LineString
  status: SegmentStatus | null;
  confidence: number | null;
  predicted_risk_24h: number | null;
};

/** GET /roads/state — same box, no geometry. Cheap enough to poll. */
export type SegmentStateRow = {
  segment_id: string;
  status: SegmentStatus | null;
  confidence: number | null;
  predicted_risk_24h: number | null;
  updated_at: string | null;
};

export type RiskType = "landslide" | "flood" | "congestion";
/** Prisma-side names; the DB stores '24h'/'72h' via @map. */
export type RiskHorizon = "24h" | "72h";

export type RiskScore = {
  risk_type: RiskType;
  horizon_h: RiskHorizon;
  probability: number;
  ts: string;
};

/** GET /roads/segments/:id — the full segment + its state + latest scores. */
export type RoadSegmentDetail = RoadSegment & {
  surface: string | null;
  oneway: string | null;
  length_m: number | null;
  max_height_m: number | null;
  max_weight_t: number | null;
  bridge_load_rating_t: number | null;
  avg_slope: number | null;
  practical_speed_kmh: number | null;
  state_updated_at: string | null;
  latest_risk: RiskScore[];
};

/** GET /predictions/heatmap — one row per segment/type/horizon, LIMIT 5000. */
export type RiskHeatmapCell = {
  segment_id: string;
  geom: GeoJsonGeometry | null; // LineString
  risk_type: RiskType;
  horizon_h: RiskHorizon;
  probability: number;
  ts: string;
};

/**
 * GET /bridges — a "bridge" is any road_segment carrying a load rating
 * (there is no Bridge table). NOTE: this route goes through the TYPED Prisma
 * client, and road_segments.geom is Unsupported() in schema.prisma, so these
 * rows come back with NO geometry — they cannot be map markers without
 * fetching each one via GET /roads/segments/:id. Decimal columns arrive as
 * strings.
 */
export type Bridge = {
  segment_id: string;
  zone_id: number | null;
  name: string | null;
  highway: string | null;
  bridge_load_rating_t: string | number | null;
  max_height_m: string | number | null;
  max_weight_t: string | number | null;
  length_m: string | number | null;
  segment_state: {
    status: SegmentStatus;
    confidence: string | number | null;
    predicted_risk_24h: string | number | null;
    updated_at: string;
  } | null;
};

export type SupplyGapSeverity = "watch" | "shortage" | "critical";

/** GET /situational-awareness/supply-gaps — Decimals arrive as strings. */
export type SupplyGap = {
  gap_id: number;
  zone_id: number | null;
  commodity_type: CommodityType;
  priority: RoutePriority | null;
  demand_qty: string | number | null;
  stock_days_remaining: string | number | null;
  is_cut_off: boolean;
  severity: SupplyGapSeverity;
  zone: { zone_id: number; name: string; level: string } | null;
};

/**
 * GET /situational-awareness/bottlenecks — grouped by road NAME, so one
 * named highway with 6 bad segments is one row, not six.
 * worst_severity_rank: 1 open → 4 impassable (a CASE in the SQL).
 */
export type Bottleneck = {
  name: string;
  zone_id: number | null;
  disrupted_segment_count: number;
  worst_severity_rank: number;
  most_common_status: SegmentStatus;
  avg_confidence: number | null;
  segment_ids: string[];
};

export type AccessibilityBand = "good" | "degraded" | "poor" | "isolated";

export type DistrictSupplyGap = {
  commodity_type: CommodityType;
  severity: SupplyGapSeverity;
  is_cut_off: boolean;
  stock_days_remaining: number | null;
};

export type DistrictConnectivity = {
  district_id: number;
  name: string;
  state_name: string | null;
  hq: { lon: number; lat: number } | null;
  baseline_duration_s: number | null;
  connectivity: number | null;
  internal_connectivity: number | null;
  is_cut_off: boolean | null;
  computed_at: string | null;
  stale: boolean;
};

export type DistrictAccessibility = DistrictConnectivity & {
  accessibility_index: number | null;
  band: AccessibilityBand | null;
  supply_gaps: DistrictSupplyGap[];
  supply_gap_count: number;
};

export type AccessibilityMeta = {
  count: number;
  cut_off_threshold: number;
  stale_after_minutes: number;
  stale_count: number;
  generated_at: string;
  weights?: { connectivity: number; internal_connectivity: number };
  formula?: string;
  bands?: Record<string, string>;
  cut_off_count?: number;
};

/** GET /users/:id/reliability — the Beta-prior trust score behind a reporter. */
export type UserReliability = {
  user_id: string;
  /** alpha / (alpha + beta) — already computed server-side. */
  reliability: number;
  reports_confirmed: number;
  reports_rejected: number;
};

/** enum NotificationChannel in schema.prisma — there is no email channel. */
export type NotificationChannel = "ws" | "push" | "sms";

/** enum NotificationStatus — delivery state only; "read" is NOT one of these. */
export type NotificationStatus = "queued" | "sent" | "delivered";

/**
 * GET /notifications/me — notification.repository.js#listForUser selects
 * these columns plus a nested alert. There is no title/body on this model
 * (schema.prisma has none) — the human-readable text has to be derived from
 * the joined alert's type/severity.
 *
 * `status` is DELIVERY state (queued → sent), not read state. Read/unread is
 * `read_at == null`, which is what PATCH /notifications/:id/read sets — the
 * two are independent, so a "sent" notification can still be unread.
 */
export type NotificationRow = {
  notification_id: number;
  alert_id: number | null;
  channel: NotificationChannel;
  status: NotificationStatus;
  read_at: string | null;
  created_at: string;
  alert: {
    alert_id: number;
    type: AlertType;
    severity: AlertSeverity;
    disruption_id: number | null;
    // Flattened server-side from the joined disruption/zone — see
    // notification.service.js#presentRow. Same meaning as on Alert.
    disruption_type: DisruptionOrReportType | null;
    trip_id: number | null;
    zone_id: number | null;
    zone_name: string | null;
    created_at: string;
  } | null;
};

/**
 * GET /gps/trips/:tripId/history — gps.service.js#present parses geom into
 * real GeoJSON and stringifies the BigInt id. Ordered ts ASC, so this is
 * already a drawable trail.
 */
export type GpsPingRow = {
  id: string;
  trip_id: number | null;
  vehicle_id: number;
  ts: string;
  speed_kmh: number | null;
  event_type: string | null;
  geom: GeoJsonGeometry | null; // Point
};
