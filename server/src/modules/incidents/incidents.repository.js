import { Prisma } from "@prisma/client";
import prisma from "../../config/database.js";

// disruptions.geom is Unsupported() in schema.prisma — every read/write
// goes through $queryRaw/$executeRaw, per prisma/RAW_SQL_NOTES.md §4.

// geom is a Point for some sources and a Polygon (buffer) for others — the
// map needs both: a single pin to click, and the buffer outline to draw as
// the affected-area circle. pointCoords() on the frontend only understands
// GeoJSON Point, so geom_centroid is what markers position on; geom stays
// the real shape (Point or Polygon) for drawing the buffer.
const SELECT_COLUMNS = Prisma.sql`
  d.disruption_id,
  d.type,
  d.severity,
  d.status,
  d.title,
  d.description,
  ST_AsGeoJSON(d.geom) AS geom,
  ST_AsGeoJSON(ST_Centroid(d.geom)) AS geom_centroid,
  d.zone_id,
  z.name AS zone_name,
  d.confidence::float8 AS confidence,
  d.confidence_breakdown,
  d.affected_segment_ids,
  d.started_at,
  d.expected_clear_at,
  d.resolved_at
`;

// LEFT JOIN — zone_id is nullable on Disruption (zone lookup can fail at
// ingest time), and a disruption with no resolved zone must still be
// returned, just with zone_name null (frontend falls back to "Unzoned").
const FROM_WITH_ZONE = Prisma.sql`
  FROM disruptions d
  LEFT JOIN administrative_zones z ON z.zone_id = d.zone_id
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
              ST_AsGeoJSON(ST_Centroid(geom)) AS geom_centroid,
              zone_id, confidence::float8 AS confidence, confidence_breakdown,
              affected_segment_ids, started_at, expected_clear_at, resolved_at
  `;
  return rows[0];
}

export async function findById(disruption_id) {
  const rows = await prisma.$queryRaw`
    SELECT ${SELECT_COLUMNS} ${FROM_WITH_ZONE} WHERE d.disruption_id = ${disruption_id} LIMIT 1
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
    ${FROM_WITH_ZONE}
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
              ST_AsGeoJSON(ST_Centroid(geom)) AS geom_centroid,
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

// incidents.service.js#applyLadder reads this BEFORE upserting the new
// status, to tell which segments are crossing INTO "impassable" for the
// first time versus already there — a segment with no row yet has no
// prior status at all (map has no entry for it, not "open").
export async function findSegmentStatuses(tx, segmentIds) {
  if (!segmentIds || !segmentIds.length) return new Map();
  const segBigInts = segmentIds.map((id) => BigInt(id));
  const rows = await tx.$queryRaw`
    SELECT segment_id::text AS segment_id, status
      FROM segment_state
     WHERE segment_id = ANY(${segBigInts}::bigint[])
  `;
  return new Map(rows.map((r) => [r.segment_id, r.status]));
}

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

export async function bulkUpsertSegmentState(tx, segmentIds, { status, confidence }) {
  if (!segmentIds || !segmentIds.length) return;
  const segBigInts = segmentIds.map((id) => BigInt(id));
  await tx.$executeRaw`
    INSERT INTO segment_state (segment_id, status, confidence, updated_at)
    SELECT unnest(${segBigInts}::bigint[]), ${status}::"SegmentStatus", ${confidence}, now()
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

// ---------------------------------------------------------------------------
// 1km Buffer Disruption, Speed Reduction & Truck Rerouting helpers
// ---------------------------------------------------------------------------

/**
 * Snaps (lon, lat) to the closest point on the nearest road segment within maxDistanceM (default 1.5km).
 * This fixes the issue of user clicking slightly off-road at broader zoom levels.
 *
 * idx_road_segments_geom is a GIST index on the plain `geometry` column, not
 * `geometry::geography` — a bare `ST_DWithin(s.geom::geography, ...)` can't use it and
 * falls back to a sequential scan over all 599k rows (~20-40s, blowing the 30s
 * transaction timeout in createDisruptionAndRerouteTrucks). Pre-filter with an
 * index-eligible `geometry` ST_DWithin using a generous degree radius (90,000 m/degree
 * safely overestimates at NER's latitudes, ~24-29°N, where a degree of longitude is
 * shorter than a degree of latitude), then re-check with the exact `geography` distance
 * for correctness at the 1.5km boundary.
 */
export async function snapToNearestRoad(tx, { lon, lat, maxDistanceM = 1500 }) {
  const maxDistanceDeg = maxDistanceM / 90000;
  const rows = await tx.$queryRaw`
    WITH pt AS (
      SELECT ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326) AS geom
    ),
    nearest AS (
      SELECT s.segment_id::text AS segment_id,
             s.name,
             ST_ClosestPoint(s.geom, pt.geom) AS snapped_geom,
             ST_Distance(s.geom::geography, pt.geom::geography) AS dist_m
        FROM road_segments s, pt
       WHERE ST_DWithin(s.geom, pt.geom, ${maxDistanceDeg})
         AND ST_DWithin(s.geom::geography, pt.geom::geography, ${maxDistanceM})
       ORDER BY dist_m ASC
       LIMIT 1
    )
    SELECT segment_id,
           name,
           dist_m::float8 AS snap_distance_m,
           ST_X(snapped_geom) AS snapped_lon,
           ST_Y(snapped_geom) AS snapped_lat
      FROM nearest;
  `;
  return rows[0] ?? null;
}

/**
 * Creates a disruption row storing the 1km geodesic buffer polygon as its geom attribute.
 */
export async function createWith1KmBuffer(tx, {
  type,
  severity,
  lon,
  lat,
  bufferM = 1000,
  zone_id = null,
  source_ref = null,
  confidence = 0.95,
  breakdown = null,
  started_at = new Date(),
  expected_clear_at = null,
}) {
  const bdJson = JSON.stringify(
    breakdown || {
      authority: 0.95,
      reliability: 0.9,
      type: `${type}_${bufferM}m_buffer`,
      created_at: new Date().toISOString(),
    }
  );

  const rows = await tx.$queryRaw`
    WITH buf AS (
      SELECT ST_Buffer(ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography, ${bufferM})::geometry AS geom
    )
    INSERT INTO disruptions (
      type, severity, status, geom, zone_id, source_ref,
      confidence, confidence_breakdown, affected_segment_ids, started_at, expected_clear_at
    )
    SELECT
      ${type}::"DisruptionOrReportType",
      ${severity}::"Severity",
      'active'::"DisruptionStatus",
      buf.geom,
      ${zone_id ?? null},
      ${source_ref ?? null},
      ${confidence},
      ${bdJson}::jsonb,
      ARRAY[]::bigint[],
      ${started_at},
      ${expected_clear_at}
    FROM buf
    RETURNING disruption_id, type, severity, status, ST_AsGeoJSON(geom) AS geom,
              ST_AsGeoJSON(ST_Centroid(geom)) AS geom_centroid,
              zone_id, confidence::float8 AS confidence, confidence_breakdown,
              affected_segment_ids, started_at, expected_clear_at, resolved_at;
  `;
  return rows[0];
}

/**
 * Finds all road_segments intersecting the 1km buffer around (lon, lat).
 */
export async function findImpactedSegmentsAndNodes(tx, { lon, lat, bufferM = 1000 }) {
  const rows = await tx.$queryRaw`
    SELECT s.segment_id::text AS segment_id,
           s.source_node::text AS source_node,
           s.target_node::text AS target_node,
           s.base_speed::float8 AS base_speed,
           s.current_speed::float8 AS current_speed
      FROM road_segments s
     WHERE ST_Intersects(
       s.geom,
       ST_Buffer(ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography, ${bufferM})::geometry
     );
  `;
  return rows;
}

/**
 * Creates a Type-A (segment-specific) disruption row whose geom is the union
 * of the affected road_segments geometries (no 1km area-wide buffer polygon).
 */
export async function createTypeADisruption(
  tx,
  {
    type = "landslide",
    severity = "critical",
    title = null,
    description = null,
    segmentIds = [],
    confidence = 0.95,
    breakdown = null,
    started_at = new Date(),
  },
) {
  const segBigInts = segmentIds.map((id) => BigInt(id));
  const bdJson = JSON.stringify(
    breakdown || {
      source: "dashboard_type_a_corridor",
      type,
      created_at: new Date().toISOString(),
    },
  );

  const rows = await tx.$queryRaw`
    WITH seg_union AS (
      SELECT ST_Union(geom) AS geom
        FROM road_segments
       WHERE segment_id = ANY(${segBigInts}::bigint[])
         AND geom IS NOT NULL
    )
    INSERT INTO disruptions (
      type, severity, status, title, description, geom,
      confidence, confidence_breakdown, affected_segment_ids, started_at
    )
    SELECT
      ${type}::"DisruptionOrReportType",
      ${severity}::"Severity",
      'active'::"DisruptionStatus",
      ${title},
      ${description},
      su.geom,
      ${confidence},
      ${bdJson}::jsonb,
      ${segBigInts}::bigint[],
      ${started_at}
    FROM seg_union su
    RETURNING disruption_id, type, severity, status, title, description,
              ST_AsGeoJSON(geom) AS geom,
              ST_AsGeoJSON(ST_Centroid(geom)) AS geom_centroid,
              zone_id, confidence::float8 AS confidence, confidence_breakdown,
              affected_segment_ids, started_at, expected_clear_at, resolved_at;
  `;
  return rows[0];
}

/**
 * Applies disruption speed & rate updates to specified segments in road_segments:
 * - Blockage (landslide, flood, construction): current_speed = 1.0 km/h, current_rate = 0.01
 * - Traffic (traffic): current_speed = 70% of current_speed, current_rate = 80% of current_rate (20% reduction)
 */
export async function applyDisruptionToSegments(tx, segmentIds, { isTraffic = false } = {}) {
  if (!segmentIds || !segmentIds.length) return [];
  const segBigInts = segmentIds.map((id) => BigInt(id));

  if (isTraffic) {
    return tx.$queryRaw`
      UPDATE road_segments
         SET base_speed    = COALESCE(base_speed, 30.0),
             base_rate     = COALESCE(base_rate, ROUND((COALESCE(base_speed, 30.0) / 3.6)::numeric, 4)),
             current_speed = GREATEST(1.0, ROUND((COALESCE(current_speed, base_speed, 30.0) * 0.70)::numeric, 2)),
             current_rate  = GREATEST(0.01, ROUND((COALESCE(current_rate, base_rate, COALESCE(base_speed, 30.0) / 3.6) * 0.80)::numeric, 4))
       WHERE segment_id = ANY(${segBigInts}::bigint[])
      RETURNING segment_id::text AS segment_id,
                source_node::text AS source_node,
                target_node::text AS target_node,
                base_speed::float8 AS base_speed,
                current_speed::float8 AS current_speed,
                base_rate::float8 AS base_rate,
                current_rate::float8 AS current_rate;
    `;
  }

  return tx.$queryRaw`
    UPDATE road_segments
       SET base_speed    = COALESCE(base_speed, 30.0),
           base_rate     = COALESCE(base_rate, ROUND((COALESCE(base_speed, 30.0) / 3.6)::numeric, 4)),
           current_speed = 1.0,
           current_rate  = 0.01
     WHERE segment_id = ANY(${segBigInts}::bigint[])
    RETURNING segment_id::text AS segment_id,
              source_node::text AS source_node,
              target_node::text AS target_node,
              base_speed::float8 AS base_speed,
              current_speed::float8 AS current_speed,
              base_rate::float8 AS base_rate,
              current_rate::float8 AS current_rate;
  `;
}

/**
 * Sets current_speed of specified segments directly to 1.0 km/h and current_rate to 0.01 in road_segments.
 */
export async function setSegmentSpeedsToOne(tx, segmentIds) {
  return applyDisruptionToSegments(tx, segmentIds, { isTraffic: false });
}

/**
 * Deletes a disruption and resets its affected segments' current_speed and current_rate
 * back to base_speed and base_rate (and segment_state back to 'open'), excluding any
 * segments still held by another active disruption.
 */
export async function deleteDisruptionAndRestoreSegments(tx, disruption_id) {
  const existingRows = await tx.$queryRaw`
    SELECT disruption_id, affected_segment_ids
      FROM disruptions
     WHERE disruption_id = ${disruption_id}
     LIMIT 1
  `;
  const existing = existingRows[0];
  if (!existing) return null;

  const affectedSegs = (existing.affected_segment_ids || []).map((id) => BigInt(id));

  // Find segments that are ALSO affected by OTHER active disruptions so we don't prematurely open them
  let segsToRestore = affectedSegs;
  if (affectedSegs.length > 0) {
    const stillActiveRows = await tx.$queryRaw`
      SELECT DISTINCT unnest(affected_segment_ids)::bigint AS segment_id
        FROM disruptions
       WHERE status = 'active'
         AND disruption_id != ${disruption_id}
         AND affected_segment_ids && ${affectedSegs}::bigint[]
    `;
    const stillActiveSet = new Set(stillActiveRows.map((r) => r.segment_id.toString()));
    segsToRestore = affectedSegs.filter((id) => !stillActiveSet.has(id.toString()));
  }

  let restoredSegments = [];
  if (segsToRestore.length > 0) {
    restoredSegments = await tx.$queryRaw`
      UPDATE road_segments
         SET current_speed = COALESCE(base_speed, 30.0),
             current_rate  = COALESCE(base_rate, ROUND((COALESCE(base_speed, 30.0) / 3.6)::numeric, 4))
       WHERE segment_id = ANY(${segsToRestore}::bigint[])
      RETURNING segment_id::text AS segment_id,
                base_speed::float8 AS base_speed,
                current_speed::float8 AS current_speed,
                base_rate::float8 AS base_rate,
                current_rate::float8 AS current_rate;
    `;

    await tx.$executeRaw`
      UPDATE segment_state
         SET status = 'open'::"SegmentStatus",
             confidence = 1.0,
             speed_alpha = 1.0,
             updated_at = now()
       WHERE segment_id = ANY(${segsToRestore}::bigint[]);
    `;
  }

  // Unlink nullable FKs on alerts & trip_reroutes before deleting the disruption row
  await tx.$executeRaw`
    UPDATE alerts SET disruption_id = NULL WHERE disruption_id = ${disruption_id};
  `;
  await tx.$executeRaw`
    UPDATE trip_reroutes SET disruption_id = NULL WHERE disruption_id = ${disruption_id};
  `;
  await tx.$executeRaw`
    DELETE FROM disruption_evidence WHERE disruption_id = ${disruption_id};
  `;
  await tx.$executeRaw`
    DELETE FROM disruptions WHERE disruption_id = ${disruption_id};
  `;

  return {
    deleted_disruption_id: disruption_id,
    restored_segment_ids: restoredSegments.map((s) => s.segment_id),
    restored_segments_count: restoredSegments.length,
  };
}

/**
 * Bulk deletes ALL disruptions, resets all slowed road_segments back to base_speed & base_rate,
 * and resets all segment_state rows back to 'open'.
 * Also returns all segment IDs that were either slowed in road_segments or listed in
 * disruptions.affected_segment_ids so OSRM can explicitly restore their baseline in .osrm.ebg.
 */
export async function deleteAllDisruptionsAndRestoreSegments(tx) {
  const countRow = await tx.$queryRaw`
    SELECT COUNT(*)::int AS count FROM disruptions
  `;
  const totalDisruptions = countRow[0]?.count ?? 0;

  const disSegRows = await tx.$queryRaw`
    SELECT DISTINCT unnest(affected_segment_ids)::text AS segment_id
      FROM disruptions
     WHERE affected_segment_ids IS NOT NULL
  `;

  const restoredSegments = await tx.$queryRaw`
    UPDATE road_segments
       SET current_speed = COALESCE(base_speed, 30.0),
           current_rate  = COALESCE(base_rate, ROUND((COALESCE(base_speed, 30.0) / 3.6)::numeric, 4))
     WHERE (current_speed IS NOT NULL AND base_speed IS NOT NULL AND current_speed < base_speed)
        OR (current_rate IS NOT NULL AND base_rate IS NOT NULL AND current_rate < base_rate)
    RETURNING segment_id::text AS segment_id
  `;

  const allRestoredIds = Array.from(
    new Set([
      ...disSegRows.map((r) => r.segment_id),
      ...restoredSegments.map((s) => s.segment_id),
    ]),
  );

  await tx.$executeRaw`
    UPDATE segment_state
       SET status = 'open'::"SegmentStatus",
           confidence = 1.0,
           speed_alpha = 1.0,
           updated_at = now()
     WHERE status != 'open'::"SegmentStatus";
  `;

  await tx.$executeRaw`
    UPDATE alerts SET disruption_id = NULL WHERE disruption_id IS NOT NULL;
  `;
  await tx.$executeRaw`
    UPDATE trip_reroutes SET disruption_id = NULL WHERE disruption_id IS NOT NULL;
  `;
  await tx.$executeRaw`
    DELETE FROM disruption_evidence;
  `;
  await tx.$executeRaw`
    DELETE FROM disruptions;
  `;

  return {
    deleted_disruptions_count: totalDisruptions,
    restored_segment_ids: allRestoredIds,
    restored_segments_count: allRestoredIds.length,
  };
}

/**
 * Emits directed 4-column OSRM edges (forward + reverse for non-oneway) for a specific list
 * of segment IDs using their current_speed and current_rate (or base_speed and base_rate when restored).
 * Expands every segment into consecutive (from_node, to_node) vertex pairs from segment_osm_nodes.
 */
export async function findDirectedEdgesForSegmentIds(db = prisma, segmentIds = []) {
  if (!segmentIds || !segmentIds.length) return [];
  const segBigInts = segmentIds.map((id) => BigInt(id));

  const rows = await db.$queryRaw`
    SELECT s.segment_id::text AS segment_id,
           COALESCE(s.oneway, 'no') AS oneway,
           LAG(n.osm_node_id) OVER (PARTITION BY n.segment_id ORDER BY n.seq)::text AS from_node,
           n.osm_node_id::text AS to_node,
           COALESCE(s.base_speed, 30.0)::float8 AS base_speed,
           COALESCE(s.current_speed, s.base_speed, 30.0)::float8 AS current_speed,
           ROUND((COALESCE(s.current_speed, s.base_speed, 30.0) / NULLIF(COALESCE(s.base_speed, 30.0), 0))::numeric, 4)::float8 AS speed_coefficient,
           GREATEST(1.0, ROUND(COALESCE(s.current_speed, s.base_speed, 30.0)::numeric, 2))::float8 AS speed,
           COALESCE(s.base_rate, ROUND((COALESCE(s.base_speed, 30.0) / 3.6)::numeric, 4))::float8 AS base_rate,
           COALESCE(s.current_rate, s.base_rate, ROUND((COALESCE(s.current_speed, s.base_speed, 30.0) / 3.6)::numeric, 4))::float8 AS current_rate,
           GREATEST(0.01, ROUND(COALESCE(s.current_rate, s.base_rate, COALESCE(s.current_speed, s.base_speed, 30.0) / 3.6)::numeric, 4))::float8 AS rate
      FROM road_segments s
      JOIN segment_osm_nodes n ON n.segment_id = s.segment_id
     WHERE s.segment_id = ANY(${segBigInts}::bigint[])
  `;

  const seenPairs = new Set();
  const edges = [];

  for (const r of rows) {
    if (!r.from_node || !r.to_node) continue;

    const fwdKey = `${r.from_node}->${r.to_node}`;
    if (!seenPairs.has(fwdKey)) {
      seenPairs.add(fwdKey);
      edges.push({
        segment_id: r.segment_id,
        from_node: r.from_node,
        to_node: r.to_node,
        base_speed: r.base_speed,
        current_speed: r.current_speed,
        speed_coefficient: r.speed_coefficient,
        speed: r.speed,
        base_rate: r.base_rate,
        current_rate: r.current_rate,
        rate: r.rate,
      });
    }

    if (String(r.oneway).toLowerCase() !== "yes") {
      const revKey = `${r.to_node}->${r.from_node}`;
      if (!seenPairs.has(revKey)) {
        seenPairs.add(revKey);
        edges.push({
          segment_id: r.segment_id,
          from_node: r.to_node,
          to_node: r.from_node,
          base_speed: r.base_speed,
          current_speed: r.current_speed,
          speed_coefficient: r.speed_coefficient,
          speed: r.speed,
          base_rate: r.base_rate,
          current_rate: r.current_rate,
          rate: r.rate,
        });
      }
    }
  }

  edges.sort((a, b) => Number(a.segment_id) - Number(b.segment_id));
  return edges;
}

/**
 * Reduces current_speed and current_rate of specified segments by a factor.
 */
export async function reduceSegmentSpeeds(tx, segmentIds, speedFactor = 0.007) {
  if (!segmentIds || !segmentIds.length) return [];
  const segBigInts = segmentIds.map((id) => BigInt(id));

  const rows = await tx.$queryRaw`
    UPDATE road_segments
       SET base_speed    = COALESCE(base_speed, 30.0),
           base_rate     = COALESCE(base_rate, ROUND((COALESCE(base_speed, 30.0) / 3.6)::numeric, 4)),
           current_speed = GREATEST(1.0, ROUND(COALESCE(base_speed, 30.0) * ${speedFactor}, 2)),
           current_rate  = GREATEST(0.01, ROUND(COALESCE(base_rate, COALESCE(base_speed, 30.0) / 3.6) * ${speedFactor}, 4))
     WHERE segment_id = ANY(${segBigInts}::bigint[])
    RETURNING segment_id::text AS segment_id,
              source_node::text AS source_node,
              target_node::text AS target_node,
              base_speed::float8 AS base_speed,
              current_speed::float8 AS current_speed,
              base_rate::float8 AS base_rate,
              current_rate::float8 AS current_rate;
  `;
  return rows;
}

/**
 * Queries all segments in the network where current_speed < base_speed or current_rate < base_rate,
 * emitting consecutive (from_node, to_node, speed, rate) directed edges from segment_osm_nodes.
 */
export async function findAllNonUnitSpeedSegments(db = prisma) {
  const rows = await db.$queryRaw`
    SELECT s.segment_id::text AS segment_id,
           COALESCE(s.oneway, 'no') AS oneway,
           LAG(n.osm_node_id) OVER (PARTITION BY n.segment_id ORDER BY n.seq)::text AS from_node,
           n.osm_node_id::text AS to_node,
           s.base_speed::float8 AS base_speed,
           s.current_speed::float8 AS current_speed,
           ROUND((s.current_speed / NULLIF(s.base_speed, 0))::numeric, 4)::float8 AS speed_coefficient,
           GREATEST(1.0, ROUND(s.current_speed::numeric, 2))::float8 AS speed,
           COALESCE(s.base_rate, ROUND((s.base_speed / 3.6)::numeric, 4))::float8 AS base_rate,
           COALESCE(s.current_rate, s.base_rate, ROUND((s.current_speed / 3.6)::numeric, 4))::float8 AS current_rate,
           GREATEST(0.01, ROUND(COALESCE(s.current_rate, s.base_rate, s.current_speed / 3.6)::numeric, 4))::float8 AS rate
      FROM road_segments s
      JOIN segment_osm_nodes n ON n.segment_id = s.segment_id
     WHERE (s.current_speed IS NOT NULL AND s.base_speed IS NOT NULL AND s.current_speed < s.base_speed)
        OR (s.current_rate IS NOT NULL AND s.base_rate IS NOT NULL AND s.current_rate < s.base_rate)
  `;

  const seenPairs = new Set();
  const edges = [];

  for (const r of rows) {
    if (!r.from_node || !r.to_node) continue;

    const fwdKey = `${r.from_node}->${r.to_node}`;
    if (!seenPairs.has(fwdKey)) {
      seenPairs.add(fwdKey);
      edges.push({
        segment_id: r.segment_id,
        from_node: r.from_node,
        to_node: r.to_node,
        base_speed: r.base_speed,
        current_speed: r.current_speed,
        speed_coefficient: r.speed_coefficient,
        speed: r.speed,
        base_rate: r.base_rate,
        current_rate: r.current_rate,
        rate: r.rate,
      });
    }

    // For bidirectional roads, also emit the reverse directed OSRM edge
    if (String(r.oneway).toLowerCase() !== "yes") {
      const revKey = `${r.to_node}->${r.from_node}`;
      if (!seenPairs.has(revKey)) {
        seenPairs.add(revKey);
        edges.push({
          segment_id: r.segment_id,
          from_node: r.to_node,
          to_node: r.from_node,
          base_speed: r.base_speed,
          current_speed: r.current_speed,
          speed_coefficient: r.speed_coefficient,
          speed: r.speed,
          base_rate: r.base_rate,
          current_rate: r.current_rate,
          rate: r.rate,
        });
      }
    }
  }

  edges.sort((a, b) => Number(a.segment_id) - Number(b.segment_id));
  return edges;
}

/**
 * Finds all active trucks (trips) whose planned_segment_ids overlap the impacted segments,
 * or whose route geometry intersects the 1km disruption buffer.
 */
export async function findTrucksOnSegments(db = prisma, segmentIds, { lon, lat, bufferM = 1000 }) {
  const segBigInts = (segmentIds || []).map((id) => BigInt(id));

  const rows = await db.$queryRaw`
    SELECT t.trip_id,
           t.shipment_id,
           t.vehicle_id,
           t.driver_id,
           t.status,
           t.planned_segment_ids,
           v.reg_no,
           v.type AS vehicle_type,
           ST_AsGeoJSON(t.planned_route_geom) AS planned_route_geom,
           ST_AsGeoJSON(t.current_route_geom) AS current_route_geom,
           ST_Length(t.planned_route_geom::geography) / 1000 AS distance_km,
           ST_Length(t.current_route_geom::geography) / 1000 AS current_distance_km,
           ST_X(s.origin_geom) AS origin_lng,
           ST_Y(s.origin_geom) AS origin_lat,
           ST_X(s.dest_geom)   AS dest_lng,
           ST_Y(s.dest_geom)   AS dest_lat
      FROM trips t
      LEFT JOIN vehicles v ON v.vehicle_id = t.vehicle_id
      LEFT JOIN shipments s ON s.shipment_id = t.shipment_id
     WHERE t.status IN ('assigned', 'in_transit', 'delayed')
       AND (
         (${segBigInts.length > 0} AND t.planned_segment_ids && ${segBigInts}::bigint[])
         OR (
           t.planned_route_geom IS NOT NULL
           AND ST_Intersects(
             t.planned_route_geom,
             ST_Buffer(ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography, ${bufferM})::geometry
           )
         )
         -- A trip that's already been rerouted once has current_route_geom
         -- set and planned_segment_ids left empty (updateTripReroute only
         -- writes segment_ids for the segment-overlap branch above when
         -- there IS a fresh matchOsmNodesToSegments result — a truck on its
         -- SECOND reroute otherwise falls through both branches above,
         -- since the original planned_route_geom is now stale road the
         -- truck isn't even driving anymore). Checking current_route_geom
         -- too means a new disruption on the truck's ACTUAL current path
         -- gets picked up, not just one on its original dispatch-time plan.
         OR (
           t.current_route_geom IS NOT NULL
           AND ST_Intersects(
             t.current_route_geom,
             ST_Buffer(ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography, ${bufferM})::geometry
           )
         )
       )
     ORDER BY t.trip_id ASC;
  `;
  return rows;
}

/**
 * Matches OSM node IDs returned by OSRM to road_segments IDs.
 */
export async function matchOsmNodesToSegments(db = prisma, nodeIds) {
  if (!nodeIds || nodeIds.length < 2) return [];
  const pairs = [];
  for (let i = 0; i < nodeIds.length - 1; i++) {
    pairs.push(BigInt(nodeIds[i]));
    pairs.push(BigInt(nodeIds[i + 1]));
  }

  const rows = await db.$queryRaw`
    SELECT DISTINCT segment_id::text AS segment_id
      FROM segment_osm_nodes
     WHERE osm_node_id = ANY(${pairs}::bigint[]);
  `;
  return rows.map((r) => BigInt(r.segment_id));
}

/**
 * Updates a trip with its newly re-routed geometry, updated segment IDs, and recalculated ETA.
 */
export async function updateTripReroute(tx = prisma, trip_id, { geometry, segmentIds, duration_s }) {
  const segmentIdArray = (segmentIds ?? []).map((id) => id.toString());
  const now = Date.now();
  const eta = duration_s != null ? new Date(now + duration_s * 1000 * 1.15) : null;
  const eta_p90 = duration_s != null ? new Date(now + duration_s * 1000 * 1.4) : null;

  if (geometry) {
    await tx.$executeRaw`
      UPDATE trips
         SET current_route_geom  = ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geometry)}), 4326),
             planned_segment_ids = ${segmentIdArray}::bigint[],
             eta                 = ${eta},
             eta_p90             = ${eta_p90}
       WHERE trip_id = ${trip_id};
    `;
  } else {
    await tx.$executeRaw`
      UPDATE trips
         SET planned_segment_ids = ${segmentIdArray}::bigint[],
             eta                 = ${eta},
             eta_p90             = ${eta_p90}
       WHERE trip_id = ${trip_id};
    `;
  }

  return { trip_id, eta, eta_p90 };
}

// --- reroute history (trip_reroutes) --------------------------------------

/**
 * Appends one row to the reroute ledger for a trip — the previous path/
 * distance/duration alongside the new one, so a SECOND reroute doesn't
 * lose the truth of what the truck was actually driving right before it
 * (current_route_geom alone gets overwritten in place on every reroute).
 */
export async function createRerouteHistory(
  db = prisma,
  {
    trip_id,
    disruption_id,
    previousGeometry,
    previousDistanceKm,
    previousDurationS,
    newGeometry,
    newDistanceKm,
    newDurationS,
    reason,
  },
) {
  const rows = previousGeometry
    ? await db.$queryRaw`
        INSERT INTO trip_reroutes (
          trip_id, disruption_id, previous_route_geom, new_route_geom,
          previous_distance_km, new_distance_km, previous_duration_s, new_duration_s, reason
        )
        VALUES (
          ${trip_id},
          ${disruption_id ?? null},
          ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(previousGeometry)}), 4326),
          ${newGeometry ? Prisma.sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(newGeometry)}), 4326)` : Prisma.sql`NULL`},
          ${previousDistanceKm ?? null},
          ${newDistanceKm ?? null},
          ${previousDurationS ?? null},
          ${newDurationS ?? null},
          ${reason ?? null}
        )
        RETURNING reroute_id, trip_id, disruption_id, created_at
      `
    : await db.$queryRaw`
        INSERT INTO trip_reroutes (
          trip_id, disruption_id, new_route_geom,
          previous_distance_km, new_distance_km, previous_duration_s, new_duration_s, reason
        )
        VALUES (
          ${trip_id},
          ${disruption_id ?? null},
          ${newGeometry ? Prisma.sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(newGeometry)}), 4326)` : Prisma.sql`NULL`},
          ${previousDistanceKm ?? null},
          ${newDistanceKm ?? null},
          ${previousDurationS ?? null},
          ${newDurationS ?? null},
          ${reason ?? null}
        )
        RETURNING reroute_id, trip_id, disruption_id, created_at
      `;
  return rows[0];
}

/**
 * The trip's most recent reroute row, if any — used to chain
 * previous_duration_s across sequential reroutes (the Nth reroute's
 * "previous leg" duration is the (N-1)th reroute's new_duration_s; nothing
 * upstream of the FIRST reroute ever stored a real duration for the
 * original dispatch-time plan, only eta).
 */
export async function findLatestRerouteForTrip(db = prisma, trip_id) {
  const rows = await db.$queryRaw`
    SELECT reroute_id, new_duration_s, new_distance_km::float8 AS new_distance_km
      FROM trip_reroutes
     WHERE trip_id = ${trip_id}
     ORDER BY created_at DESC
     LIMIT 1
  `;
  return rows[0] ?? null;
}

/**
 * Full reroute history for a trip, most recent first — the read side for
 * GET /deliveries/:id/reroutes and for TripRoutePanel/CommandMapView to
 * find the true immediately-prior path instead of always falling back to
 * the original planned_route_geom.
 */
export async function findReroutesForTrip(trip_id) {
  return prisma.$queryRaw`
    SELECT reroute_id, trip_id, disruption_id,
           ST_AsGeoJSON(previous_route_geom) AS previous_route_geom,
           ST_AsGeoJSON(new_route_geom) AS new_route_geom,
           previous_distance_km::float8 AS previous_distance_km,
           new_distance_km::float8 AS new_distance_km,
           previous_duration_s,
           new_duration_s,
           reason,
           created_at
      FROM trip_reroutes
     WHERE trip_id = ${trip_id}
     ORDER BY created_at DESC
  `;
}
