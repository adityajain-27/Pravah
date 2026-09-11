import { AppError } from "../../../shared/errors/app.error.js";
import * as repo from "./road.repository.js";

// repo rows carry geom as a GeoJSON string (ST_AsGeoJSON) — parse it into
// a real object so API consumers get GeoJSON, not a string to re-parse.
function presentGeom(row) {
  if (!row) return row;
  const { geom, ...rest } = row;
  return { ...rest, geom: geom ? JSON.parse(geom) : null };
}

export async function getSegmentsInBbox({ min_lon, min_lat, max_lon, max_lat, zoom }) {
  const rows = await repo.segmentsInBbox({
    minLon: min_lon,
    minLat: min_lat,
    maxLon: max_lon,
    maxLat: max_lat,
    zoom,
  });
  return rows.map(presentGeom);
}

export function getStateInBbox({ min_lon, min_lat, max_lon, max_lat }) {
  return repo.stateInBbox({ minLon: min_lon, minLat: min_lat, maxLon: max_lon, maxLat: max_lat });
}

export async function getSegmentById(segment_id) {
  const segment = await repo.findSegmentById(segment_id);
  if (!segment) throw AppError.notFound("Road segment not found");

  const risk = await repo.latestRiskScores(segment_id);
  return { ...presentGeom(segment), latest_risk: risk };
}

// PATCH /roads/segments/:id/state — officer manual override, separate from
// incidents.service.js#applyLadder (the evidence-backed automatic path).
// Both write the same table; this one exists for the case a human just
// needs to correct it directly (e.g. a road reopened faster than any new
// field-report evidence would clear it).
export async function updateSegmentState(segment_id, data) {
  const segment = await repo.findSegmentById(segment_id);
  if (!segment) throw AppError.notFound("Road segment not found");
  return repo.upsertSegmentState(segment_id, data);
}
