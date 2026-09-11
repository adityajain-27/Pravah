import prisma from "../../../config/database.js";

// There's no standalone Bridge table — a bridge is any road_segment that
// carries a load rating. bridge_load_rating_t is the marker column.
export function list({ where, skip, take }) {
  return prisma.roadSegment.findMany({
    where: { ...where, bridge_load_rating_t: { not: null } },
    skip,
    take,
    orderBy: { segment_id: "asc" },
    include: { segment_state: true },
  });
}

export function count(where) {
  return prisma.roadSegment.count({
    where: { ...where, bridge_load_rating_t: { not: null } },
  });
}

export function findById(segment_id) {
  return prisma.roadSegment.findFirst({
    where: { segment_id, bridge_load_rating_t: { not: null } },
    include: { segment_state: true },
  });
}

export function updateRating(segment_id, data) {
  return prisma.roadSegment.update({
    where: { segment_id },
    data,
    include: { segment_state: true },
  });
}
