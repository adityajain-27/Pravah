import { Prisma } from "@prisma/client";
import prisma from "../../config/database.js";

// geom is `Unsupported("geometry(Point, 4326)")` in schema.prisma — invisible
// to the typed Prisma Client, so every read/write touching it goes through
// $queryRaw/$executeRaw, per prisma/RAW_SQL_NOTES.md §4 (same pattern as
// modules/shipments/shipment.repository.js).

const SELECT_COLUMNS = Prisma.sql`
  f.report_id,
  f.client_report_id,
  f.reporter_id,
  ST_AsGeoJSON(f.geom) AS geom,
  f.snapped_segment_id::text AS snapped_segment_id,
  f.gps_accuracy_m::float8 AS gps_accuracy_m,
  f.snap_distance_m::float8 AS snap_distance_m,
  f.type,
  f.severity,
  f.photo_keys,
  f.captured_at,
  f.status,
  f.created_at
`;

// Same columns, unaliased — for RETURNING clauses on bare INSERT/UPDATE
// statements that have no `f` alias to qualify against.
const RETURNING_COLUMNS = Prisma.sql`
  report_id,
  client_report_id,
  reporter_id,
  ST_AsGeoJSON(geom) AS geom,
  snapped_segment_id::text AS snapped_segment_id,
  gps_accuracy_m::float8 AS gps_accuracy_m,
  snap_distance_m::float8 AS snap_distance_m,
  type,
  severity,
  photo_keys,
  captured_at,
  status,
  created_at
`;

// A field report is "in" a district if its point falls inside that
// district's zone polygon — same reasoning as
// shipment.repository.js#districtFilter. districtId === null means
// unrestricted (admin / state_officer).
function districtFilter(districtId) {
  if (districtId == null) return Prisma.sql`TRUE`;
  return Prisma.sql`
    EXISTS (
      SELECT 1 FROM administrative_zones z
      WHERE z.zone_id = ${districtId}
        AND ST_Within(f.geom, z.geom)
    )
  `;
}

export async function findByClientId(client_report_id) {
  const rows = await prisma.$queryRaw`
    SELECT ${SELECT_COLUMNS} FROM field_reports f
    WHERE f.client_report_id = ${client_report_id}::uuid
    LIMIT 1
  `;
  return rows[0] ?? null;
}

// Insert + set geometry in one statement — a report row with no geometry
// would look valid to every downstream query and silently participate in
// nothing spatial (docs/SERVER_PLAN.md §8.3.2). Caller wraps this and the
// snap update in the same transaction.
export async function create(tx, { client_report_id, reporter_id, lon, lat, gps_accuracy_m, type, severity, photo_keys, captured_at }) {
  const rows = await tx.$queryRaw`
    INSERT INTO field_reports (
      client_report_id, reporter_id, geom, gps_accuracy_m,
      type, severity, photo_keys, captured_at, status
    )
    VALUES (
      ${client_report_id}::uuid,
      ${reporter_id}::uuid,
      ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326),
      ${gps_accuracy_m ?? null},
      ${type}::"DisruptionOrReportType",
      ${severity}::"Severity",
      ${photo_keys}::text[],
      ${captured_at},
      'pending'::"FieldReportStatus"
    )
    RETURNING ${RETURNING_COLUMNS}
  `;
  return rows[0];
}

// findCandidateSegments and setSnap both take `tx` so they run inside the
// same transaction as create() — see field-report.service.js#submitReport.
export async function findCandidateSegments(tx, { lon, lat, radiusM }) {
  return tx.$queryRaw`
    WITH p AS (SELECT ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326) AS pt)
    SELECT s.segment_id::text AS segment_id,
           ST_Distance(s.geom::geography, p.pt::geography) AS dist_m
      FROM road_segments s, p
     WHERE ST_DWithin(s.geom::geography, p.pt::geography, ${radiusM})
     ORDER BY dist_m ASC
     LIMIT 5
  `;
}

export async function setSnap(tx, report_id, { segment_id, dist_m }) {
  const rows = await tx.$queryRaw`
    UPDATE field_reports
       SET snapped_segment_id = ${segment_id},
           snap_distance_m = ${dist_m}
     WHERE report_id = ${report_id}
    RETURNING ${RETURNING_COLUMNS}
  `;
  return rows[0];
}

export async function list({ where, districtId, skip, take }) {
  const conditions = [districtFilter(districtId)];
  if (where.status) conditions.push(Prisma.sql`f.status = ${where.status}::"FieldReportStatus"`);
  if (where.type) conditions.push(Prisma.sql`f.type = ${where.type}::"DisruptionOrReportType"`);

  const whereClause = Prisma.join(conditions, " AND ");

  return prisma.$queryRaw`
    SELECT ${SELECT_COLUMNS}
    FROM field_reports f
    WHERE ${whereClause}
    ORDER BY f.created_at DESC
    LIMIT ${take} OFFSET ${skip}
  `;
}

export async function count({ where, districtId }) {
  const conditions = [districtFilter(districtId)];
  if (where.status) conditions.push(Prisma.sql`f.status = ${where.status}::"FieldReportStatus"`);
  if (where.type) conditions.push(Prisma.sql`f.type = ${where.type}::"DisruptionOrReportType"`);

  const whereClause = Prisma.join(conditions, " AND ");

  const rows = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS count FROM field_reports f WHERE ${whereClause}
  `;
  return rows[0].count;
}

export async function findById(report_id, districtId = undefined) {
  const conditions = [Prisma.sql`f.report_id = ${report_id}`];
  if (districtId !== undefined) conditions.push(districtFilter(districtId));

  const rows = await prisma.$queryRaw`
    SELECT ${SELECT_COLUMNS}
    FROM field_reports f
    WHERE ${Prisma.join(conditions, " AND ")}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function updateStatus(report_id, status) {
  const rows = await prisma.$queryRaw`
    UPDATE field_reports
       SET status = ${status}::"FieldReportStatus"
     WHERE report_id = ${report_id}
    RETURNING ${RETURNING_COLUMNS}
  `;
  return rows[0] ?? null;
}

export function findReporterById(reporter_id) {
  return prisma.user.findUnique({
    where: { user_id: reporter_id },
    select: { user_id: true, reliability_alpha: true, reliability_beta: true },
  });
}

// Confirm/reject moves the Beta-distribution reliability prior (α/β) and the
// confirmed/rejected counters together, in one update — same shape as
// user.repository.js's reliability fields, just written to from here since
// this is the only module that produces a confirm/reject event.
export function adjustReporterReliability(reporter_id, { alphaDelta, betaDelta, confirmedDelta, rejectedDelta }) {
  return prisma.user.update({
    where: { user_id: reporter_id },
    data: {
      reliability_alpha: { increment: alphaDelta },
      reliability_beta: { increment: betaDelta },
      reports_confirmed: { increment: confirmedDelta },
      reports_rejected: { increment: rejectedDelta },
    },
  });
}
