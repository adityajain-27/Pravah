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
  f.gps_accuracy_m::float8 AS gps_accuracy_m,
  f.type,
  f.severity,
  f.incident_type,
  f.photo_keys,
  f.description,
  f.ai_caption,
  f.highway_ref,
  f.landmark_a,
  f.landmark_b,
  f.quality_score,
  f.credibility_score,
  f.confidence_score,
  f.status,
  f.review_note,
  f.reviewed_at,
  f.captured_at,
  f.created_at
`;

// Same columns, unaliased — for RETURNING clauses on bare INSERT/UPDATE
// statements that have no `f` alias to qualify against.
const RETURNING_COLUMNS = Prisma.sql`
  report_id,
  client_report_id,
  reporter_id,
  ST_AsGeoJSON(geom) AS geom,
  gps_accuracy_m::float8 AS gps_accuracy_m,
  type,
  severity,
  incident_type,
  photo_keys,
  description,
  ai_caption,
  highway_ref,
  landmark_a,
  landmark_b,
  quality_score,
  credibility_score,
  confidence_score,
  captured_at,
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
// nothing spatial (docs/SERVER_PLAN.md §8.3.2). Caller wraps this in a transaction.
export async function create(tx, { client_report_id, reporter_id, lon, lat, gps_accuracy_m, type, severity, photo_keys, note, captured_at }) {
  const rows = await tx.$queryRaw`
    INSERT INTO field_reports (
      client_report_id, reporter_id, geom, gps_accuracy_m,
      type, severity, photo_keys, description, captured_at
    )
    VALUES (
      ${client_report_id}::uuid,
      ${reporter_id}::uuid,
      ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326),
      ${gps_accuracy_m ?? null},
      ${type}::"DisruptionOrReportType",
      ${severity}::"Severity",
      ${photo_keys}::text[],
      ${note ?? null},
      ${captured_at}
    )
    RETURNING ${RETURNING_COLUMNS}
  `;
  return rows[0];
}

// Kept for backward compatibility or direct segment lookups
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
  // snapped_segment_id column is deprecated in next-gen FRP; no-op return
  void segment_id;
  void dist_m;
  return findById(report_id);
}

export async function list({ where, districtId, skip, take }) {
  const conditions = [districtFilter(districtId)];
  if (where.type) conditions.push(Prisma.sql`f.type = ${where.type}::"DisruptionOrReportType"`);
  if (where.status) conditions.push(Prisma.sql`f.status = ${where.status}::"FieldReportStatus"`);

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
  if (where.type) conditions.push(Prisma.sql`f.type = ${where.type}::"DisruptionOrReportType"`);
  if (where.status) conditions.push(Prisma.sql`f.status = ${where.status}::"FieldReportStatus"`);

  const whereClause = Prisma.join(conditions, " AND ");

  const rows = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS count FROM field_reports f WHERE ${whereClause}
  `;
  return rows[0].count;
}

function reporterConditions(where, reporterId) {
  const conditions = [Prisma.sql`f.reporter_id = ${reporterId}::uuid`];
  if (where.type) conditions.push(Prisma.sql`f.type = ${where.type}::"DisruptionOrReportType"`);
  if (where.status) conditions.push(Prisma.sql`f.status = ${where.status}::"FieldReportStatus"`);
  return Prisma.join(conditions, " AND ");
}

// Reports submitted by one user (GET /field-reports/mine).
export async function listByReporter({ where, reporterId, skip, take }) {
  return prisma.$queryRaw`
    SELECT ${SELECT_COLUMNS}
    FROM field_reports f
    WHERE ${reporterConditions(where, reporterId)}
    ORDER BY f.created_at DESC
    LIMIT ${take} OFFSET ${skip}
  `;
}

export async function countByReporter({ where, reporterId }) {
  const rows = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS count FROM field_reports f WHERE ${reporterConditions(where, reporterId)}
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

// Only moves a still-pending report, so two officers deciding at once can't both win.
// Returns null when it lost the race (or the id doesn't exist).
export async function updateStatus(report_id, status, { note, reviewerId }) {
  const rows = await prisma.$queryRaw`
    UPDATE field_reports
       SET status = ${status}::"FieldReportStatus",
           review_note = ${note ?? null},
           reviewed_by = ${reviewerId}::uuid,
           reviewed_at = now()
     WHERE report_id = ${report_id} AND status = 'pending'
    RETURNING report_id
  `;
  return rows.length ? findById(report_id) : null;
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