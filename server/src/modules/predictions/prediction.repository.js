import { Prisma } from "@prisma/client";
import prisma from "../../config/database.js";

// risk_scores has no geometry column, but it's still $queryRaw throughout:
// road_segments.geom (joined for the heatmap) is Unsupported() in
// schema.prisma, same reasoning as infrastructure/roads/road.repository.js.
//
// horizon_h's real Postgres values are the string literals '24h'/'72h'
// (schema.prisma's RiskHorizon enum uses @map to expose h24/h72 to JS) —
// raw SQL must use the DB-side strings, not the Prisma-side names.

// For POST /predictions/refresh — the demo "score everything now" button.
// Capped: this is a manual trigger a human clicks, not something that
// should ever try to batch-score the whole 200k-segment network in one
// call to the ML service.
const REFRESH_SEGMENT_CAP = 2000;

export async function listSegmentIdsForRefresh() {
  const rows = await prisma.$queryRaw`
    SELECT segment_id::text AS segment_id FROM road_segments LIMIT ${REFRESH_SEGMENT_CAP}
  `;
  return rows.map((r) => r.segment_id);
}

export async function latestForSegment(segment_id) {
  return prisma.$queryRaw`
    SELECT DISTINCT ON (risk_type, horizon_h)
           risk_type, horizon_h, probability::float8 AS probability, ts
      FROM risk_scores
     WHERE segment_id = ${segment_id}
     ORDER BY risk_type, horizon_h, ts DESC
  `;
}

// Heatmap layer: latest score per segment within a bbox, one row per
// segment (the highest-probability risk_type/horizon for that segment) so
// the map doesn't have to reconcile multiple overlapping scores client-side.
export async function heatmapInBbox({ minLon, minLat, maxLon, maxLat, riskType, horizon }) {
  const conditions = [Prisma.sql`TRUE`];
  if (riskType) conditions.push(Prisma.sql`r.risk_type = ${riskType}::"RiskType"`);
  if (horizon) conditions.push(Prisma.sql`r.horizon_h = ${horizon}::"RiskHorizon"`);
  const whereClause = Prisma.join(conditions, " AND ");

  return prisma.$queryRaw`
    WITH latest AS (
      SELECT DISTINCT ON (r.segment_id, r.risk_type, r.horizon_h)
             r.segment_id, r.risk_type, r.horizon_h, r.probability, r.ts
        FROM risk_scores r
       WHERE r.segment_id IS NOT NULL AND ${whereClause}
       ORDER BY r.segment_id, r.risk_type, r.horizon_h, r.ts DESC
    )
    SELECT s.segment_id::text AS segment_id,
           ST_AsGeoJSON(s.geom) AS geom,
           l.risk_type, l.horizon_h, l.probability::float8 AS probability, l.ts
      FROM latest l
      JOIN road_segments s ON s.segment_id = l.segment_id
     WHERE s.geom && ST_MakeEnvelope(${minLon}, ${minLat}, ${maxLon}, ${maxLat}, 4326)
     LIMIT 5000
  `;
}

// docs/SERVER_PLAN.md §8.9's hard rule: this INSERT is the only thing this
// module ever does to risk_scores/segment_state, and it never touches
// segment_state.status — only predicted_risk_24h. incidents.service.js's
// applyLadder() is the only code allowed to write status.
export async function recordScores(tx, scores) {
  for (const s of scores) {
    await tx.$executeRaw`
      INSERT INTO risk_scores (segment_id, ts, horizon_h, risk_type, probability)
      VALUES (${s.segment_id}, ${s.ts}, ${s.horizon}::"RiskHorizon", ${s.risk_type}::"RiskType", ${s.probability})
    `;
    if (s.horizon === "24h") {
      await tx.$executeRaw`
        INSERT INTO segment_state (segment_id, predicted_risk_24h, updated_at)
        VALUES (${s.segment_id}, ${s.probability}, now())
        ON CONFLICT (segment_id) DO UPDATE
          SET predicted_risk_24h = EXCLUDED.predicted_risk_24h,
              updated_at = now()
      `;
    }
  }
}
