import { Prisma } from "@prisma/client";
import prisma from "../../config/database.js";

// alerts.geom is `Unsupported("geometry(Geometry, 4326)")` in
// schema.prisma, so it's invisible to the typed Prisma Client — every
// read/write here goes through $queryRaw, per prisma/RAW_SQL_NOTES.md §4
// (same pattern as modules/shipments/shipment.repository.js).

const SELECT_COLUMNS = Prisma.sql`
  a.alert_id,
  a.type,
  a.severity,
  a.disruption_id,
  a.trip_id,
  a.zone_id,
  ST_AsGeoJSON(a.geom) AS geom,
  a.created_at
`;

const RETURNING_COLUMNS = Prisma.sql`
  alert_id, type, severity, disruption_id, trip_id, zone_id,
  ST_AsGeoJSON(geom) AS geom, created_at
`;

function pointSql(lat, lng) {
  if (lat == null || lng == null) return Prisma.sql`NULL`;
  return Prisma.sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)`;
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
    FROM alerts a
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
    SELECT ${SELECT_COLUMNS} FROM alerts a WHERE a.alert_id = ${alert_id} LIMIT 1
  `;
  return rows[0] ?? null;
}

// Alert-fatigue guard re-checked at the Node boundary: has an alert of
// this exact type+severity already fired for this disruption recently?
// AlertIntelligenceEngine already dedupes on the Python side, but a
// retried webhook (network blip, at-least-once delivery) shouldn't create
// a second canonical row here.
export async function findRecentDuplicate({ disruption_id, type, severity, windowMinutes = 30 }) {
  if (disruption_id == null) return null;
  const rows = await prisma.$queryRaw`
    SELECT alert_id FROM alerts
    WHERE disruption_id = ${disruption_id}
      AND type = ${type}::"AlertType"
      AND severity = ${severity}::"AlertSeverity"
      AND created_at > NOW() - (${windowMinutes} || ' minutes')::interval
    LIMIT 1
  `;
  return rows[0] ?? null;
}
