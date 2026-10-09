import * as repo from "./alerts.repository.js";
import {
  findZoneContainingPoint,
  findZonesIntersectingPolygon,
  findZonesByLgdCodes,
} from "../../shared/utils/geofence.js";
import { emitAlertCreated } from "../../integrations/websocket/ws.emitter.js";
import { fanOutForAlert } from "../notifications/notification.service.js";
import { rescoreDisruption } from "../incidents/incidents.service.js";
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

export async function listAlerts({ page = 1, limit = 20, severity, type, source = "sachet", districtId }) {
  // NOTE: alerts.zone_id scoping by district isn't applied here yet — see
  // TODO in ingestMlEvent() about Alert.zone_id not always being set.
  // Once that's reliable, thread districtId into alerts.repository.js the
  // same way shipment.repository.js#districtFilter does.
  void districtId;
  const where = { severity, type };
  const skip = (page - 1) * limit;

  if (source === "model") {
    const [rows, total] = await Promise.all([
      repo.list({ where, skip, take: limit }),
      repo.count(where),
    ]);
    return { rows, page, limit, total };
  }

  if (source === "all") {
    const [sRows, sTotal, mRows, mTotal] = await Promise.all([
      repo.listSachetAlerts({ where, skip: 0, take: limit * 2 }),
      repo.countSachetAlerts(where),
      repo.list({ where, skip: 0, take: limit * 2 }),
      repo.count(where),
    ]);
    const merged = [...sRows, ...mRows].sort((a, b) => {
      const tA = new Date(a.created_at || a.effective || 0).getTime();
      const tB = new Date(b.created_at || b.effective || 0).getTime();
      return tB - tA;
    });
    const rows = merged.slice(skip, skip + limit);
    return { rows, page, limit, total: sTotal + mTotal };
  }

  // Default: 'sachet' — read alerts from sachet_alerts table whose expires > NOW(), recent first
  const [rows, total] = await Promise.all([
    repo.listSachetAlerts({ where, skip, take: limit }),
    repo.countSachetAlerts(where),
  ]);

  return { rows, page, limit, total };
}

export async function getAlertById(alert_id) {
  const numericId = Number(alert_id);
  if (!isNaN(numericId)) {
    const sachet = await repo.findSachetById(numericId);
    if (sachet) return sachet;
    const alert = await repo.findById(numericId);
    if (alert) return alert;
  }
  throw AppError.notFound("Alert not found");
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
  //
  // UPDATE: source_ref now exists on Disruption (see prisma migration
  // 20260912000000_add_government_alert_evidence_and_disruption_source_ref,
  // added for the SACHET path below). Wiring ML incidents through it too
  // is a follow-up — left as disruption_id = null here still, to keep this
  // change scoped to the SACHET integration rather than also touching the
  // ML ingest contract.
  const disruption_id = null;
  const trip_id = null;

  const zone_id = await findZoneContainingPoint(payload.lat, payload.lon).catch((err) => {
    logger.warn({ err }, "zone lookup failed during alert ingest — continuing with zone_id=null");
    return null;
  });

  // lat/lng, not disruption_id: ML events aren't linked to a Disruption
  // (see the TODO above), so proximity is the only identity the dedupe
  // guard can use on this path.
  const duplicate = await repo.findRecentDuplicate({
    disruption_id,
    type,
    severity,
    lat: payload.lat,
    lng: payload.lon,
  });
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

// --- SACHET (NDMA CAP) -> Node enum mapping --------------------------------
//
// CAP's <cap:event> is free text set by whichever agency issued the alert
// (IMD, CWC, SDMA, ...) — there is no fixed enum on their side. This is a
// best-effort keyword classifier, not an exhaustive one; unmatched events
// fall through to `null` and are intentionally NOT turned into a
// Disruption (see ingestGovernmentAlert below) since e.g. a generic
// "Moderate Rain" advisory isn't itself a road disruption the way a flood
// or landslide alert is. Extend this list as new event strings are seen
// in production feeds.
const SACHET_EVENT_TYPE_MAP = [
  [/landslide|land\s*slide|mudslide/i, "landslide"],
  [/flood|flash flood|inundation/i, "flood"],
  [/bridge/i, "bridge_damage"],
  [/road (damage|breach|collapse)/i, "road_damage"],
];

// schema.prisma::DisruptionOrReportType -> ::AlertType, for the SACHET path.
//
// This exists because the obvious-looking shortcut is wrong: the previous
// code did `INCIDENT_TYPE_MAP[capAlert.event]`, but that map is keyed by
// Python's IncidentType enum values ("LANDSLIDE") while capAlert.event is
// CAP free text ("Heavy Rainfall Warning"), so the lookup could never hit
// and every SACHET alert silently fell through to the fallback. Going via
// `type` — the value mapSachetEventType() already resolved — keeps the
// keyword classification in exactly one place. Kept aligned with the
// equivalent rows in INCIDENT_TYPE_MAP so ML and SACHET alerts for the same
// hazard get the same AlertType.
const DISRUPTION_TO_ALERT_TYPE = {
  landslide: "high_risk",
  flood: "high_risk",
  road_damage: "high_risk",
  bridge_damage: "blocked_road",
  road_blockage: "blocked_road",
  congestion: "delay",
  traffic_disruption: "delay",
  other: "delay",
};

export function mapDisruptionTypeToAlertType(disruptionType) {
  return DISRUPTION_TO_ALERT_TYPE[disruptionType] || "blocked_road";
}

export function mapSachetEventType(capEvent) {
  if (!capEvent) return null;
  for (const [pattern, type] of SACHET_EVENT_TYPE_MAP) {
    if (pattern.test(capEvent)) return type;
  }
  return null;
}

// CAP severity ("Extreme" | "Severe" | "Moderate" | "Minor" | "Unknown")
// -> schema.prisma::Severity (used on Disruption) and ::AlertSeverity
// (used on Alert). Two separate maps because the two enums don't line up
// 1:1 (Disruption has no "info"-equivalent below "low").
const CAP_TO_DISRUPTION_SEVERITY = {
  Extreme: "critical",
  Severe: "high",
  Moderate: "medium",
  Minor: "low",
};

const CAP_TO_ALERT_SEVERITY = {
  Extreme: "emergency",
  Severe: "critical",
  Moderate: "warning",
  Minor: "info",
};

export function mapCapSeverity(capSeverity) {
  return {
    disruptionSeverity: CAP_TO_DISRUPTION_SEVERITY[capSeverity] || "medium",
    alertSeverity: CAP_TO_ALERT_SEVERITY[capSeverity] || "warning",
  };
}

// "authority x reliability x recency" per the confidence_breakdown comment
// on Disruption in schema.prisma. SACHET is an official government source,
// so authority is fixed high; reliability nudges up/down with CAP
// certainty; recency isn't applied here since this weight is computed at
// ingest time (i.e. recency = 1.0 at the moment it's written) — decay over
// time is the confidence engine's job when it re-scores stored evidence,
// not this ingest function's.
const CERTAINTY_RELIABILITY = {
  Observed: 1.0,
  Likely: 0.85,
  Possible: 0.6,
  Unlikely: 0.3,
  Unknown: 0.5,
};

function computeEvidenceWeight(certainty) {
  const AUTHORITY = 0.9; // government/IMD/CWC source
  const reliability = CERTAINTY_RELIABILITY[certainty] ?? 0.5;
  return Number((AUTHORITY * reliability).toFixed(4));
}

// Entry point for the SACHET poller (integrations/government/government.client.js
// -> modules/alerts/government-alert.poller.js -> here, one call per parsed
// CAP alert). Unlike ingestMlEvent(), a SACHET alert covers an AREA
// (polygon and/or a list of LGD district codes), not a single point, and
// is treated as EVIDENCE feeding the confidence-scoring pipeline (per the
// README's "Multi-Source Alert Ingestion -> Confidence Scoring System"
// flow) rather than an immediate, unconditional Alert — a flood advisory
// from IMD is one input toward confirming a disruption, same as a field
// report is, not an automatic override of it.
//
// capAlert shape (from government.client.js#pollState):
//   { identifier, event, severity, certainty, urgency, headline,
//     effective, onset, expires, areaDesc, state, districtCodes: string[],
//     polygon: [[lat, lon], ...] }
export async function ingestGovernmentAlert(capAlert) {
  const type = mapSachetEventType(capAlert.event);
  if (!type) {
    logger.info(`SACHET alert ${capAlert.identifier} ("${capAlert.event}") — no road-disruption mapping, skipped`);
    return { skipped: true, reason: "unmapped_event_type" };
  }

  const { disruptionSeverity, alertSeverity } = mapCapSeverity(capAlert.severity);
  const source_ref = `sachet:${capAlert.identifier}`;

  await repo.upsertSachetAlert({
    identifier: capAlert.identifier,
    event: capAlert.event,
    event_name: type,
    category: capAlert.category,
    severity: capAlert.severity,
    certainty: capAlert.certainty,
    urgency: capAlert.urgency,
    headline: capAlert.headline,
    description: capAlert.description,
    areaDesc: capAlert.areaDesc,
    state: capAlert.state,
    references_id: capAlert.references_id,
    polygon: capAlert.polygon,
    districtCodes: capAlert.districtCodes,
    sent: capAlert.sent,
    effective: capAlert.effective,
    onset: capAlert.onset,
    expires: capAlert.expires,
  }).catch((err) => logger.warn({ err }, `sachet_alerts upsert failed for ${capAlert.identifier}`));

  // Polygon is the precise signal; LGD codes are the fallback when a
  // polygon wasn't returned (not guaranteed by SACHET for every alert —
  // see government.client.js's header comment).
  let zoneIds = [];
  if (capAlert.polygon?.length) {
    zoneIds = await findZonesIntersectingPolygon(capAlert.polygon).catch((err) => {
      logger.warn({ err }, `polygon zone lookup failed for ${capAlert.identifier}`);
      return [];
    });
  }
  if (zoneIds.length === 0 && capAlert.districtCodes?.length) {
    zoneIds = await findZonesByLgdCodes(capAlert.districtCodes).catch((err) => {
      logger.warn({ err }, `LGD code zone lookup failed for ${capAlert.identifier}`);
      return [];
    });
  }
  const primaryZoneId = zoneIds[0] ?? null;

  const existing = await repo.findDisruptionBySourceRef(source_ref);

  let disruption_id;
  if (existing) {
    // Same SACHET identifier, still active — SACHET sent an "Update"
    // revision (extended validity, escalated severity, etc). Refresh the
    // mutable fields; APPEND new evidence either way (see repo comment).
    disruption_id = existing.disruption_id;
    await repo.updateDisruptionOnReIngest({
      disruption_id,
      severity: disruptionSeverity,
      expected_clear_at: capAlert.expires ? new Date(capAlert.expires) : null,
      title: capAlert.headline ?? null,
      description: capAlert.description ?? null,
    });
  } else {
    const created = await repo.createDisruption({
      type,
      severity: disruptionSeverity,
      zone_id: primaryZoneId,
      polygon: capAlert.polygon,
      source_ref,
      started_at: capAlert.effective ? new Date(capAlert.effective) : new Date(),
      expected_clear_at: capAlert.expires ? new Date(capAlert.expires) : null,
      title: capAlert.headline ?? null,
      description: capAlert.description ?? null,
    });
    disruption_id = created.disruption_id;
  }

  await repo.addDisruptionEvidence({
    disruption_id,
    weight: computeEvidenceWeight(capAlert.certainty),
    captured_at: capAlert.sent ? new Date(capAlert.sent) : new Date(),
  });

  // Evidence on its own changes nothing a driver can see: routing reads
  // segment_state, and only incidents.service.js writes it. Without this
  // call the whole "official alert -> confidence -> avoid that road" chain
  // stopped at the evidence table — the ingest recorded the NDMA warning
  // and then routed trucks through it anyway. Non-fatal: the alert +
  // notification below still go out even if re-scoring fails.
  try {
    const scored = await rescoreDisruption(disruption_id);
    logger.info(
      `SACHET ${capAlert.identifier}: disruption ${disruption_id} rescored to ${scored.confidence} (${scored.status}), ${scored.affected_segment_count} segments`,
    );
  } catch (err) {
    logger.error({ err, disruption_id }, "confidence rescore failed after SACHET ingest");
  }

  // Alert-fatigue guard, same as ingestMlEvent(): don't re-notify on every
  // poll tick for an unchanged alert, only on first ingest or a genuine
  // severity change.
  const alertType = mapDisruptionTypeToAlertType(type);
  const duplicate = await repo.findRecentDuplicate({ disruption_id, type: alertType, severity: alertSeverity });
  if (duplicate) {
    logger.info(`SACHET ingest: evidence recorded, notification skipped (duplicate of alert ${duplicate.alert_id})`);
    return { deduped: true, disruption_id, alert_id: duplicate.alert_id };
  }

  const alert = await repo.createWithPolygon({
    type: alertType,
    severity: alertSeverity,
    disruption_id,
    zone_id: primaryZoneId,
    polygon: capAlert.polygon,
  });

  try {
    emitAlertCreated(alert);
  } catch (err) {
    logger.error({ err }, "ws emit failed after SACHET alert ingest");
  }

  try {
    await fanOutForAlert({
      ...alert,
      title: capAlert.headline || `${capAlert.event} — ${capAlert.areaDesc || capAlert.state}`,
      road_name: null,
    });
  } catch (err) {
    logger.error({ err }, "notification fan-out failed after SACHET alert ingest");
  }

  return { deduped: false, disruption_id, alert_id: alert.alert_id };
}
