import { Prisma } from "@prisma/client";
import prisma from "../../config/database.js";

// disruptions.geom is Unsupported() in schema.prisma — every read/write
// goes through $queryRaw/$executeRaw, per prisma/RAW_SQL_NOTES.md §4.

const SELECT_COLUMNS = Prisma.sql`
  d.disruption_id,
  d.type,
  d.severity,
  d.status,
  ST_AsGeoJSON(d.geom) AS geom,
  d.zone_id,
  d.confidence::float8 AS confidence,
  d.confidence_breakdown,
  d.affected_segment_ids,
  d.started_at,
  d.expected_clear_at,
  d.resolved_at
`;

// docs/SERVER_PLAN.md §8.4.1's dedupe query — is there already an ACTIVE
// disruption of this type within radiusM, started within sinceHours?
// tx-scoped so it runs in the same transaction as the create-or-append
// decision in incidents.service.js#ingestReport.
export async function findNearbyActive(tx, { lon, lat, type, radiusM, sinceHours }) {
  const rows = await tx.$queryRaw`
    SELECT disruption_id, confidence::float8 AS confidence
      FROM disruptions
     WHERE status = 'active'
       AND type = ${type}::"DisruptionOrReportType"
       AND started_at > now() - (${sinceHours} || ' hours')::interval
       AND ST_DWithin(geom::geography,
                      ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography,
                      ${radiusM})
     ORDER BY ST_Distance(geom::geography,
                          ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography)
     LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function create(tx, { type, severity, lon, lat, zone_id, started_at }) {
  const rows = await tx.$queryRaw`
    INSERT INTO disruptions (type, severity, status, geom, zone_id, started_at)
    VALUES (
      ${type}::"DisruptionOrReportType",
      ${severity}::"Severity",
      'active'::"DisruptionStatus",
      ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326),
      ${zone_id ?? null},
      ${started_at}
    )
    RETURNING disruption_id, type, severity, status, ST_AsGeoJSON(geom) AS geom,
              zone_id, confidence::float8 AS confidence, confidence_breakdown,
              affected_segment_ids, started_at, expected_clear_at, resolved_at
  `;
  return rows[0];
}

export async function findById(disruption_id) {
  const rows = await prisma.$queryRaw`
    SELECT ${SELECT_COLUMNS} FROM disruptions d WHERE d.disruption_id = ${disruption_id} LIMIT 1
  `;
  return rows[0] ?? null;
}

function buildWhere({ zone_id, type, status, min_confidence }) {
  const conditions = [Prisma.sql`TRUE`];
  if (zone_id != null) conditions.push(Prisma.sql`d.zone_id = ${zone_id}`);
  if (type) conditions.push(Prisma.sql`d.type = ${type}::"DisruptionOrReportType"`);
  if (status) conditions.push(Prisma.sql`d.status = ${status}::"DisruptionStatus"`);
  if (min_confidence != null) conditions.push(Prisma.sql`d.confidence >= ${min_confidence}`);
  return Prisma.join(conditions, " AND ");
}

export async function list({ where, skip, take }) {
  const whereClause = buildWhere(where);
  return prisma.$queryRaw`
    SELECT ${SELECT_COLUMNS}
    FROM disruptions d
    WHERE ${whereClause}
    ORDER BY d.started_at DESC
    LIMIT ${take} OFFSET ${skip}
  `;
}

export async function count(where) {
  const whereClause = buildWhere(where);
  const rows = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS count FROM disruptions d WHERE ${whereClause}
  `;
  return rows[0].count;
}

export async function updateConfidence(tx, disruption_id, { confidence, breakdown }) {
  await tx.$executeRaw`
    UPDATE disruptions
       SET confidence = ${confidence},
           -- Keep source traceability written by ingestion alongside the
           -- recomputed trust factors. The confidence engine owns its keys;
           -- source_metadata is append-only provenance.
           confidence_breakdown = COALESCE(confidence_breakdown, '{}'::jsonb)
             || ${JSON.stringify(breakdown)}::jsonb
     WHERE disruption_id = ${disruption_id}
  `;
}

export async function recordFieldReportSource(tx, disruption_id, report) {
  const source = JSON.stringify({
    report_id: report.report_id,
    client_report_id: report.client_report_id,
    captured_at: report.captured_at,
    source_type: "FIELD_REPORT",
  });
  await tx.$executeRaw`
    UPDATE disruptions
       SET confidence_breakdown = jsonb_set(
         COALESCE(confidence_breakdown, '{}'::jsonb),
         '{source_metadata,field_reports}',
         COALESCE(confidence_breakdown #> '{source_metadata,field_reports}', '[]'::jsonb)
           || ${source}::jsonb,
         true
       )
     WHERE disruption_id = ${disruption_id}
  `;
}

export async function updateStatus(disruption_id, status) {
  const resolvedAt = status === "resolved" ? Prisma.sql`now()` : Prisma.sql`NULL`;
  const rows = await prisma.$queryRaw`
    UPDATE disruptions
       SET status = ${status}::"DisruptionStatus",
           resolved_at = ${resolvedAt}
     WHERE disruption_id = ${disruption_id}
    RETURNING disruption_id, type, severity, status, ST_AsGeoJSON(geom) AS geom,
              zone_id, confidence::float8 AS confidence, confidence_breakdown,
              affected_segment_ids, started_at, expected_clear_at, resolved_at
  `;
  return rows[0] ?? null;
}

// --- evidence ------------------------------------------------------------

// APPEND-ONLY per schema.prisma's comment on DisruptionEvidence — never
// updated, so "why did it reroute?" stays a plain SELECT over history.
export async function appendEvidence(tx, disruption_id, { source_type, reporter_id, supports, weight, captured_at }) {
  const rows = await tx.$queryRaw`
    INSERT INTO disruption_evidence (disruption_id, source_type, reporter_id, supports, weight, captured_at)
    VALUES (
      ${disruption_id},
      ${source_type}::"EvidenceSourceType",
      ${reporter_id ?? null}::uuid,
      ${supports},
      ${weight ?? null},
      ${captured_at}
    )
    RETURNING evidence_id, disruption_id, source_type, reporter_id, supports,
              weight::float8 AS weight, captured_at, ingested_at
  `;
  return rows[0];
}

// Full evidence ledger for a disruption, joined with each reporter's
// current role + reliability — computeConfidence() needs both per row
// (docs/SERVER_PLAN.md §8.4.2's evidence shape), and this join is cheap:
// evidence rows per disruption are few, never partitioned or paginated.
//
// `db` is the client to read through, and it MUST be the transaction
// client when called inside one: recomputeConfidence() runs immediately
// after appendEvidence(tx, ...), and a read on the global client can't see
// that uncommitted row — which silently scored every brand-new disruption
// at confidence 0, i.e. status "open".
export async function findEvidenceForDisruption(db, disruption_id) {
  return db.$queryRaw`
    SELECT e.evidence_id, e.source_type, e.reporter_id, e.supports,
           e.weight::float8 AS weight, e.captured_at, e.ingested_at,
           u.role AS reporter_role,
           u.reliability_alpha::float8 AS reporter_alpha,
           u.reliability_beta::float8 AS reporter_beta
      FROM disruption_evidence e
      LEFT JOIN users u ON u.user_id = e.reporter_id
     WHERE e.disruption_id = ${disruption_id}
     ORDER BY e.ingested_at ASC
  `;
}

// --- segment_state (applyLadder) -----------------------------------------

// The ONLY place segment_state.status is written — docs/SERVER_PLAN.md
// §8.4.3's hard rule: ML output (predictions module) never sets `status`,
// only `predicted_risk_24h`. Upsert because a segment may have no row yet,
// or an old one from a previous disruption.
export async function upsertSegmentState(tx, segment_id, { status, confidence }) {
  await tx.$executeRaw`
    INSERT INTO segment_state (segment_id, status, confidence, updated_at)
    VALUES (${segment_id}, ${status}::"SegmentStatus", ${confidence}, now())
    ON CONFLICT (segment_id) DO UPDATE
      SET status = EXCLUDED.status,
          confidence = EXCLUDED.confidence,
          updated_at = now()
  `;
}

// --- impact calculator -----------------------------------------------------

export async function segmentsWithinBuffer(tx, disruption_id, bufferM) {
  return tx.$queryRaw`
    WITH d AS (SELECT geom FROM disruptions WHERE disruption_id = ${disruption_id})
    SELECT s.segment_id::text AS segment_id
      FROM road_segments s, d
     WHERE ST_Intersects(s.geom, ST_Buffer(d.geom::geography, ${bufferM})::geometry)
  `;
}

export async function setAffectedSegments(tx, disruption_id, segmentIds) {
  await tx.disruption.update({
    where: { disruption_id },
    data: { affected_segment_ids: segmentIds },
  });
}

// GET /disruptions/:id/impact — trips whose planned route overlaps any
// affected segment. && is a real array-overlap operator here (needs the
// GIN index on trips.planned_segment_ids per PLAN_RECONCILIATION.md §7 —
// not yet migrated, flagged there, not this module's job to add).
export async function findAffectedTrips(segmentIds) {
  if (!segmentIds.length) return [];
  return prisma.$queryRaw`
    SELECT trip_id, shipment_id, vehicle_id, driver_id, status
      FROM trips
     WHERE status IN ('assigned', 'in_transit', 'delayed')
       AND planned_segment_ids && ${segmentIds}::bigint[]
  `;
}
