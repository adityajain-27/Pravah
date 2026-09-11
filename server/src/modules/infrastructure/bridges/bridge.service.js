import { AppError } from "../../../shared/errors/app.error.js";
import * as repo from "./bridge.repository.js";

// segment_id is BigInt — doesn't survive JSON.stringify, so stringify it
// for the API response (same convention as the roads submodule).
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

export async function listBridges({ page, limit, zone_id, max_load_rating_t }) {
  const where = {
    ...(zone_id !== undefined && { zone_id }),
    ...(max_load_rating_t !== undefined && { bridge_load_rating_t: { lte: max_load_rating_t } }),
  };

  const [rows, total] = await Promise.all([
    repo.list({ where, skip: (page - 1) * limit, take: limit }),
    repo.count(where),
  ]);

  return { rows: rows.map(present), total };
}

export async function getBridge(segment_id) {
  const bridge = await repo.findById(segment_id);
  if (!bridge) throw AppError.notFound("Bridge not found");
  return present(bridge);
}

// Vehicles are matched against bridge_load_rating_t (gvw_tonnes check, see
// schema.prisma) and max_height_m — keeping these current is what keeps
// routing from sending an overweight truck over an unsafe bridge.
export async function updateBridgeRating(segment_id, data) {
  const existing = await repo.findById(segment_id);
  if (!existing) throw AppError.notFound("Bridge not found");
  const updated = await repo.updateRating(segment_id, data);
  return present(updated);
}
