import { AppError } from "../../../shared/errors/app.error.js";
import * as repo from "./road.repository.js";

// segment_id (and node ids) are BigInt in Postgres/Prisma — BigInt doesn't
// survive JSON.stringify, so stringify it for the API response.
function present(segment) {
  if (!segment) return segment;
  return {
    ...segment,
    segment_id: segment.segment_id.toString(),
    osm_way_id: segment.osm_way_id?.toString() ?? null,
    source_node: segment.source_node?.toString() ?? null,
    target_node: segment.target_node?.toString() ?? null,
  };
}

export async function listRoadSegments({ page, limit, zone_id, status, highway }) {
  const where = {
    ...(zone_id !== undefined && { zone_id }),
    ...(highway && { highway }),
    ...(status && { segment_state: { status } }),
  };

  const [rows, total] = await Promise.all([
    repo.list({ where, skip: (page - 1) * limit, take: limit }),
    repo.count(where),
  ]);

  return { rows: rows.map(present), total };
}

export async function getRoadSegment(segment_id) {
  const segment = await repo.findById(segment_id);
  if (!segment) throw AppError.notFound("Road segment not found");
  return present(segment);
}

export async function updateRoadState(segment_id, data) {
  const segment = await repo.findById(segment_id);
  if (!segment) throw AppError.notFound("Road segment not found");
  await repo.upsertState(segment_id, data);
  return getRoadSegment(segment_id);
}
