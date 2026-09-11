import prisma from "../../config/database.js";
import { logger } from "../../config/logger.js";
import { AppError } from "../../shared/errors/app.error.js";
import { batchRisk } from "../../integrations/ml-service/ml.client.js";
import * as repo from "./prediction.repository.js";

function presentGeom(row) {
  if (!row) return row;
  const { geom, ...rest } = row;
  return { ...rest, geom: geom ? JSON.parse(geom) : null };
}

export async function getSegmentRisk(segment_id) {
  const scores = await repo.latestForSegment(segment_id);
  if (!scores.length) throw AppError.notFound("No risk scores for this segment");
  return { segment_id: segment_id.toString(), scores };
}

export async function getHeatmap({ min_lon, min_lat, max_lon, max_lat, risk_type, horizon }) {
  const rows = await repo.heatmapInBbox({
    minLon: min_lon,
    minLat: min_lat,
    maxLon: max_lon,
    maxLat: max_lat,
    riskType: risk_type,
    horizon,
  });
  return rows.map(presentGeom);
}

// POST /predictions/refresh — admin-only manual trigger (the demo button).
// docs/SERVER_PLAN.md §8.9: routing reads risk_scores/segment_state from
// the TABLE, never live FastAPI — this is the only place that calls the
// ML service, and it's a batch job, not something on a driver's request
// path. batchRisk() already never throws; a failed/unreachable ML service
// just leaves yesterday's scores standing.
export async function refreshScores(horizon = "24h") {
  const segmentIds = await repo.listSegmentIdsForRefresh();
  if (!segmentIds.length) return { scored: 0, horizon };

  const result = await batchRisk(segmentIds, horizon);
  if (!result?.scores?.length) {
    logger.warn("predictions refresh: no scores returned, nothing written");
    return { scored: 0, horizon };
  }

  const now = new Date();
  const scores = result.scores.map((s) => ({
    segment_id: BigInt(s.segment_id),
    ts: now,
    horizon,
    risk_type: s.risk_type,
    probability: s.probability,
  }));

  await prisma.$transaction((tx) => repo.recordScores(tx, scores));
  return { scored: scores.length, horizon };
}
