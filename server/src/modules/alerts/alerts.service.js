import * as repo from "./alerts.repository.js";
import { findZoneContainingPoint } from "../../shared/utils/geofence.js";
import { emitAlertCreated } from "../../integrations/websocket/ws.emitter.js";
import { fanOutForAlert } from "../notifications/notification.service.js";
import { logger } from "../../config/logger.js";
import { AppError } from "../../shared/errors/app.error.js";

// --- Python (field_intelligence) -> Node enum mapping ---------------------
//
// The two sides model alerts at different granularities on purpose (Python
// needs a rich incident taxonomy for ML classification; Node's Alert model
// only needs enough to route+notify). These maps are the single place that
// reconciles them — update both here if either enum changes.

// app/schemas/incident.py::IncidentType -> schema.prisma::AlertType
const INCIDENT_TYPE_MAP = {
  ROAD_BLOCKAGE: "blocked_road",
  FALLEN_TREE: "blocked_road",
  BRIDGE_DAMAGE: "blocked_road",
  LANDSLIDE: "high_risk",
  FLOOD: "high_risk",
  ROAD_DAMAGE: "high_risk",
  INFRASTRUCTURE_DAMAGE: "high_risk",
  TRAFFIC_DISRUPTION: "delay",
  VEHICLE_INCIDENT: "delay",
  OTHER: "delay",
};

// app/schemas/alert.py::AlertLevel -> schema.prisma::AlertSeverity
// (5 Python levels -> 4 Node levels; WATCH folds down into "info" since
// it's a below-threshold heads-up, not something worth paging anyone for)
const ALERT_LEVEL_MAP = {
  INFO: "info",
  WATCH: "info",
  WARNING: "warning",
  HIGH_ALERT: "critical",
  CRITICAL_ALERT: "emergency",
};

// Fallback if payload.alert_level is missing for some reason — map off the
// raw incident severity instead (coarser, but keeps ingest from failing).
const SEVERITY_LEVEL_MAP = {
  LOW: "info",
  MODERATE: "warning",
  HIGH: "critical",
  CRITICAL: "emergency",
};

export function mapIncidentType(pythonIncidentType) {
  return INCIDENT_TYPE_MAP[pythonIncidentType] || "delay";
}

export function mapAlertSeverity({ alert_level, severity }) {
  return ALERT_LEVEL_MAP[alert_level] || SEVERITY_LEVEL_MAP[severity] || "info";
}

export async function listAlerts({ page, limit, severity, type, districtId }) {
  // NOTE: alerts.zone_id scoping by district isn't applied here yet — see
  // TODO in ingestMlEvent() about Alert.zone_id not always being set.
  // Once that's reliable, thread districtId into alerts.repository.js the
  // same way shipment.repository.js#districtFilter does.
  void districtId;
  const where = { severity, type };
  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    repo.list({ where, skip, take: limit }),
    repo.count(where),
  ]);

  return { rows, page, limit, total };
}

export async function getAlertById(alert_id) {
  const alert = await repo.findById(alert_id);
  if (!alert) throw AppError.notFound("Alert not found");
  return alert;
}

// Entry point for POST /internal/alerts/ingest — called by
// field_intelligence's AlertIntelligenceEngine (via a node_backend_client.py
// that doesn't exist yet; this endpoint is what it should POST to).
export async function ingestMlEvent(payload) {
  const type = mapIncidentType(payload.incident_type);
  const severity = mapAlertSeverity({
    alert_level: payload.payload?.alert_level,
    severity: payload.severity,
  });

  // TODO: Disruption.disruption_id has no column that maps back to
  // Python's string incident_id ("INC-xxxx"), so this alert can't be
  // linked to a canonical Disruption row yet. Either add a
  // `source_ref String?` column to the Disruption model (same pattern
  // already used on AdministrativeZone/RoadSegment) or keep a small
  // separate incident_id -> disruption_id lookup table. Left null for now
  // rather than guessing.
  const disruption_id = null;
  const trip_id = null;

  const zone_id = await findZoneContainingPoint(payload.lat, payload.lon).catch((err) => {
    logger.warn({ err }, "zone lookup failed during alert ingest — continuing with zone_id=null");
    return null;
  });

  const duplicate = await repo.findRecentDuplicate({ disruption_id, type, severity });
  if (duplicate) {
    logger.info(`Ingest skipped — duplicate of alert ${duplicate.alert_id} within dedupe window`);
    return { deduped: true, alert_id: duplicate.alert_id };
  }

  const alert = await repo.create({
    type,
    severity,
    disruption_id,
    trip_id,
    zone_id,
    lat: payload.lat,
    lng: payload.lon,
  });

  // Best-effort side effects — neither should fail the ingest response.
  // The ML side only needs a 2xx to know the alert landed; realtime fan-out
  // and notification dispatch are allowed to degrade independently.
  try {
    emitAlertCreated(alert);
  } catch (err) {
    logger.error({ err }, "ws emit failed after alert ingest");
  }

  try {
    await fanOutForAlert({
      ...alert,
      lat: payload.lat,
      lng: payload.lon,
      title: payload.payload?.title || `${payload.incident_type} on ${payload.road_name || "unknown road"}`,
      road_name: payload.road_name,
    });
  } catch (err) {
    logger.error({ err }, "notification fan-out failed after alert ingest");
  }

  return { deduped: false, alert_id: alert.alert_id };
}
