import { Prisma } from "@prisma/client";
import prisma from "../../../config/database.js";

// road_segments.geom and segment_state are read-mostly here — geom is
// Unsupported() in schema.prisma so every read goes through $queryRaw, per
// prisma/RAW_SQL_NOTES.md §4. idx_road_segments_geom (GIST) already exists
// (prisma/migrations/20260910183500_road_network_gpkg_align), so `&&` below
// actually uses an index rather than seq-scanning road_segments.

const MAX_ROWS = 5000;

// docs/SERVER_PLAN.md §8.5: at low zoom you're drawing a whole state — full
// precision geometry ships megabytes the browser immediately throws away.
// tolerance in degrees, doubling per zoom level below 13.
function simplifyTolerance(zoom) {
  return zoom >= 13 ? 0 : 0.0005 * Math.pow(2, 13 - zoom);
}

export async function segmentsInBbox({ minLon, minLat, maxLon, maxLat, zoom }) {
  const tolerance = simplifyTolerance(zoom);
  const geomExpr =
    tolerance > 0
      ? Prisma.sql`ST_AsGeoJSON(ST_SimplifyPreserveTopology(s.geom, ${tolerance}))`
      : Prisma.sql`ST_AsGeoJSON(s.geom)`;

  return prisma.$queryRaw`
    SELECT s.segment_id::text AS segment_id,
           s.name,
           s.highway,
           ${geomExpr} AS geom,
           st.status,
           st.confidence::float8 AS confidence,
           st.predicted_risk_24h::float8 AS predicted_risk_24h
      FROM road_segments s
      LEFT JOIN segment_state st USING (segment_id)
     WHERE s.geom && ST_MakeEnvelope(${minLon}, ${minLat}, ${maxLon}, ${maxLat}, 4326)
     LIMIT ${MAX_ROWS}
  `;
}

// Bulk status/confidence for the map's colour layer — no geometry, so no
// simplification and no MAX_ROWS cap needed the same way (this is a status
// join, not geometry serialization; a bare segment_id+status row is tiny).
export async function stateInBbox({ minLon, minLat, maxLon, maxLat }) {
  return prisma.$queryRaw`
    SELECT s.segment_id::text AS segment_id,
           st.status,
           st.confidence::float8 AS confidence,
           st.predicted_risk_24h::float8 AS predicted_risk_24h,
           st.updated_at
      FROM road_segments s
      LEFT JOIN segment_state st USING (segment_id)
     WHERE s.geom && ST_MakeEnvelope(${minLon}, ${minLat}, ${maxLon}, ${maxLat}, 4326)
     LIMIT ${MAX_ROWS}
  `;
}

// One segment + its current state + latest risk score, for the detail
// panel. Latest risk score is looked up separately (risk_scores is its own
// time-series table per horizon/type, not 1:1 with a segment).
export async function findSegmentById(segment_id) {
  const rows = await prisma.$queryRaw`
    SELECT s.segment_id::text AS segment_id,
           s.name,
           s.highway,
           s.surface,
           s.oneway,
           ST_AsGeoJSON(s.geom) AS geom,
           s.length_m::float8 AS length_m,
           s.max_height_m::float8 AS max_height_m,
           s.max_weight_t::float8 AS max_weight_t,
           s.bridge_load_rating_t::float8 AS bridge_load_rating_t,
           s.base_speed::float8 AS base_speed,
           s.current_speed::float8 AS current_speed,
           s.base_rate::float8 AS base_rate,
           s.current_rate::float8 AS current_rate,
           s.base_speed::float8 AS practical_speed_kmh,
           sf.avg_slope::float8 AS avg_slope,
           sf.disaster_proneness::float8 AS disaster_proneness,
           sf.ease_of_rerouting::float8 AS ease_of_rerouting,
           st.status,
           st.confidence::float8 AS confidence,
           st.predicted_risk_24h::float8 AS predicted_risk_24h,
           st.updated_at AS state_updated_at
      FROM road_segments s
      LEFT JOIN segment_state st USING (segment_id)
      LEFT JOIN segment_features sf USING (segment_id)
     WHERE s.segment_id = ${segment_id}
     LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function latestRiskScores(segment_id) {
  return prisma.$queryRaw`
    SELECT DISTINCT ON (risk_type, horizon_h)
           risk_type, horizon_h, probability::float8 AS probability, ts
      FROM risk_scores
     WHERE segment_id = ${segment_id}
     ORDER BY risk_type, horizon_h, ts DESC
  `;
}

// PATCH /roads/segments/:id/state — an officer's manual correction/override
// (e.g. "PWD confirms this road reopened"). segment_state.segment_id is the
// PK, so most segments have no row until something disrupts them — upsert,
// same as incidents.repository.js#upsertSegmentState. NOTE: that function
// is the confidence engine's own write path (docs/SERVER_PLAN.md §8.4.3's
// hard rule: it's the only code that sets status from evidence); this one
// is the separate, explicit officer-override path — keep both call sites
// but never let ML/predictions code call either directly.
export async function upsertSegmentState(segment_id, { status, confidence, predicted_risk_24h }) {
  const rows = await prisma.$queryRaw`
    INSERT INTO segment_state (segment_id, status, confidence, predicted_risk_24h, updated_at)
    VALUES (
      ${segment_id},
      ${status ?? "open"}::"SegmentStatus",
      ${confidence ?? null},
      ${predicted_risk_24h ?? null},
      now()
    )
    ON CONFLICT (segment_id) DO UPDATE
      SET status = COALESCE(${status ?? null}::"SegmentStatus", segment_state.status),
          confidence = COALESCE(${confidence ?? null}, segment_state.confidence),
          predicted_risk_24h = COALESCE(${predicted_risk_24h ?? null}, segment_state.predicted_risk_24h),
          updated_at = now()
    RETURNING segment_id::text AS segment_id, status, confidence::float8 AS confidence,
              predicted_risk_24h::float8 AS predicted_risk_24h, updated_at
  `;
  return rows[0];
}
