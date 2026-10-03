import { Prisma } from "@prisma/client";
import prisma from "../../config/database.js";

// alerts.geom is `Unsupported("geometry(Geometry, 4326)")` in
// schema.prisma, so it's invisible to the typed Prisma Client — every
// read/write here goes through $queryRaw, per prisma/RAW_SQL_NOTES.md §4
// (same pattern as modules/shipments/shipment.repository.js).

// a.type/a.severity are the coarse routing taxonomy (AlertType has only
// blocked_road/high_risk/delay/district_cutoff — see schema.prisma). The
// actual hazard (landslide/flood/road_damage/...) lives on the linked
// Disruption row, and a human-readable place name lives on
// AdministrativeZone — neither was being joined in, so every list/detail
// read returned the coarse fields only and the dashboard had nothing more
// specific to show than "High Risk · warning" for every row. Both joins
// are LEFT JOINs: disruption_id and zone_id are nullable on Alert (ML
// ingest has no Disruption link yet; zone lookup can fail), and a null
// disruption/zone must not drop the alert row itself.
const SELECT_COLUMNS = Prisma.sql`
  a.alert_id,
  a.type,
  a.severity,
  a.disruption_id,
  d.type AS disruption_type,
  d.title AS disruption_title,
  d.description AS disruption_description,
  d.started_at AS disruption_started_at,
  d.expected_clear_at AS disruption_expected_clear_at,
  a.trip_id,
  a.zone_id,
  z.name AS zone_name,
  ST_AsGeoJSON(a.geom) AS geom,
  a.created_at
`;

const FROM_WITH_JOINS = Prisma.sql`
  FROM alerts a
  LEFT JOIN disruptions d ON d.disruption_id = a.disruption_id
  LEFT JOIN administrative_zones z ON z.zone_id = a.zone_id
`;

// lat/lng are returned alongside geom because notification.service.js
// #fanOutForAlert needs raw coordinates for findDriversNearPoint(), and
// parsing them back out of the GeoJSON string at every call site is worse.
// ST_Centroid is a no-op for the point geometry create() writes and gives
// the representative centre for the polygon createWithPolygon() writes —
// without these two columns, SACHET alerts reached fan-out with
// lat/lng === undefined and nearby-driver targeting silently returned [].
const RETURNING_COLUMNS = Prisma.sql`
  alert_id, type, severity, disruption_id, trip_id, zone_id,
  ST_AsGeoJSON(geom) AS geom,
  ST_Y(ST_Centroid(geom))::float8 AS lat,
  ST_X(ST_Centroid(geom))::float8 AS lng,
  created_at
`;

function pointSql(lat, lng) {
  if (lat == null || lng == null) return Prisma.sql`NULL`;
  return Prisma.sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)`;
}

// [[lat, lon], ...] -> ST_GeomFromText(...) — same lon/lat flip and
// ring-closing as shared/utils/geofence.js#polygonWkt. Duplicated rather
// than imported to keep this file's only dependency direction "raw SQL
// helpers stay local to the repository that uses them" (matches how
// pointSql() above isn't shared either); consolidate into one helper
// module if a third caller shows up.
function polygonSql(coords) {
  if (!coords || coords.length < 3) return Prisma.sql`NULL`;

  const ring = coords.map(([lat, lon]) => `${lon} ${lat}`);
  const [firstLat, firstLon] = coords[0];
  const [lastLat, lastLon] = coords[coords.length - 1];
  if (firstLat !== lastLat || firstLon !== lastLon) {
    ring.push(`${firstLon} ${firstLat}`);
  }
  const wkt = `POLYGON((${ring.join(", ")}))`;
  return Prisma.sql`ST_SetSRID(ST_GeomFromText(${wkt}), 4326)`;
}

export async function create({
  type,
  severity,
  disruption_id = null,
  trip_id = null,
  zone_id = null,
  lat = null,
  lng = null,
}) {
  const rows = await prisma.$queryRaw`
    INSERT INTO alerts (type, severity, disruption_id, trip_id, zone_id, geom)
    VALUES (
      ${type}::"AlertType",
      ${severity}::"AlertSeverity",
      ${disruption_id},
      ${trip_id},
      ${zone_id},
      ${pointSql(lat, lng)}
    )
    RETURNING ${RETURNING_COLUMNS}
  `;
  return rows[0];
}

// Polygon-geometry counterpart to create() above — used for SACHET alerts,
// which arrive as an area, not a point. zone_id here is "one representative
// district" for the FK column; the full set of affected districts is
// tracked on the linked Disruption row instead (Alert has only a single
// zone_id column, per schema.prisma).
export async function createWithPolygon({
  type,
  severity,
  disruption_id = null,
  trip_id = null,
  zone_id = null,
  polygon = null,
}) {
  const rows = await prisma.$queryRaw`
    INSERT INTO alerts (type, severity, disruption_id, trip_id, zone_id, geom)
    VALUES (
      ${type}::"AlertType",
      ${severity}::"AlertSeverity",
      ${disruption_id},
      ${trip_id},
      ${zone_id},
      ${polygonSql(polygon)}
    )
    RETURNING ${RETURNING_COLUMNS}
  `;
  return rows[0];
}

function buildWhere({ severity, type }) {
  const conditions = [Prisma.sql`TRUE`];
  if (severity) conditions.push(Prisma.sql`a.severity = ${severity}::"AlertSeverity"`);
  if (type) conditions.push(Prisma.sql`a.type = ${type}::"AlertType"`);
  return Prisma.join(conditions, " AND ");
}

export async function list({ where, skip, take }) {
  const whereClause = buildWhere(where);
  return prisma.$queryRaw`
    SELECT ${SELECT_COLUMNS}
    ${FROM_WITH_JOINS}
    WHERE ${whereClause}
    ORDER BY a.created_at DESC
    LIMIT ${take} OFFSET ${skip}
  `;
}

export async function count(where) {
  const whereClause = buildWhere(where);
  const rows = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS count FROM alerts a WHERE ${whereClause}
  `;
  return rows[0].count;
}

export async function findById(alert_id) {
  const rows = await prisma.$queryRaw`
    SELECT ${SELECT_COLUMNS} ${FROM_WITH_JOINS} WHERE a.alert_id = ${alert_id} LIMIT 1
  `;
  return rows[0] ?? null;
}

// Alert-fatigue guard re-checked at the Node boundary: has an alert of
// this exact type+severity already fired recently?
// AlertIntelligenceEngine already dedupes on the Python side, but a
// retried webhook (network blip, at-least-once delivery) shouldn't create
// a second canonical row here.
//
// Two ways to say "the same alert", because the two ingest paths know
// different things:
//   - SACHET has a Disruption row (matched by source_ref), so identity is
//     disruption_id + type + severity.
//   - ML ingest has no Disruption link yet (see the TODO in
//     alerts.service.js#ingestMlEvent), only a point. Matching on
//     type+severity alone would suppress genuinely different incidents in
//     different districts, so it's type+severity WITHIN radiusM of the
//     same spot.
// Without the second branch this returned null immediately for every ML
// event and the guard never fired at all.
export async function findRecentDuplicate({
  disruption_id,
  type,
  severity,
  lat = null,
  lng = null,
  radiusM = 500,
  windowMinutes = 30,
}) {
  let identity;
  if (disruption_id != null) {
    identity = Prisma.sql`disruption_id = ${disruption_id}`;
  } else if (lat != null && lng != null) {
    identity = Prisma.sql`
      disruption_id IS NULL
      AND geom IS NOT NULL
      AND ST_DWithin(geom::geography, ${pointSql(lat, lng)}::geography, ${radiusM})
    `;
  } else {
    // Nothing to key on — an unlinked, un-located alert can't be
    // recognised as a repeat of anything, so let it through rather than
    // silently deduping unrelated events together.
    return null;
  }

  const rows = await prisma.$queryRaw`
    SELECT alert_id FROM alerts
    WHERE ${identity}
      AND type = ${type}::"AlertType"
      AND severity = ${severity}::"AlertSeverity"
      AND created_at > NOW() - (${windowMinutes} || ' minutes')::interval
    LIMIT 1
  `;
  return rows[0] ?? null;
}

// ---------------------------------------------------------------------
// Disruption / DisruptionEvidence writes needed for SACHET ingest.
//
// NOTE: there is no dedicated `disruptions` module in this codebase yet
// (Disruption only exists as a Prisma model + the disruption_id FK on
// Alert). These belong there once that module exists — kept here for now
// so ingestGovernmentAlert() has somewhere real to call rather than
// inventing a parallel module structure unasked.
// ---------------------------------------------------------------------

// Finds an existing, still-active Disruption previously created from this
// exact SACHET identifier, so re-polling the same alert (SACHET issues
// "Update" msgType revisions of the same identifier) updates one row
// instead of creating duplicates. Relies on Disruption.source_ref — see
// the migration in this same change for why that column didn't exist
// before (same gap already flagged in ingestMlEvent()'s TODO for the
// Python incident_id case; this reuses that column with a "sachet:" prefix
// to keep the two source namespaces distinguishable).
export async function findDisruptionBySourceRef(source_ref) {
  const rows = await prisma.$queryRaw`
    SELECT disruption_id FROM disruptions
    WHERE source_ref = ${source_ref} AND status != 'resolved'
    LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function createDisruption({
  type,
  severity,
  zone_id,
  polygon,
  source_ref,
  started_at,
  expected_clear_at,
  title = null,
  description = null,
}) {
  const rows = await prisma.$queryRaw`
    INSERT INTO disruptions (type, severity, status, zone_id, geom, source_ref, started_at, expected_clear_at, title, description)
    VALUES (
      ${type}::"DisruptionOrReportType",
      ${severity}::"Severity",
      'active',
      ${zone_id},
      ${polygonSql(polygon)},
      ${source_ref},
      ${started_at},
      ${expected_clear_at},
      ${title},
      ${description}
    )
    RETURNING disruption_id
  `;
  return rows[0];
}

export async function updateDisruptionOnReIngest({ disruption_id, severity, expected_clear_at, title = null, description = null }) {
  await prisma.$queryRaw`
    UPDATE disruptions
    SET severity = ${severity}::"Severity",
        expected_clear_at = ${expected_clear_at},
        title = COALESCE(${title}, title),
        description = COALESCE(${description}, description)
    WHERE disruption_id = ${disruption_id}
  `;
}

// APPEND-ONLY per schema.prisma comment on DisruptionEvidence — every
// re-poll of an unchanged SACHET alert still gets its own evidence row
// (recency of official confirmation is itself signal for the confidence
// engine), it just doesn't create a second Disruption.
export async function addDisruptionEvidence({ disruption_id, weight, captured_at }) {
  await prisma.disruptionEvidence.create({
    data: {
      disruption_id,
      source_type: "government_alert",
      supports: true,
      weight,
      captured_at,
    },
  });
}
