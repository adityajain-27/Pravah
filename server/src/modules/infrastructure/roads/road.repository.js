import prisma from "../../../config/database.js";

// segment_state is 1:1 with road_segments but only exists once a segment
// has ever had a status computed for it — include, don't require, it.
const STATE_INCLUDE = { segment_state: true };

export function list({ where, skip, take }) {
  return prisma.roadSegment.findMany({
    where,
    skip,
    take,
    orderBy: { segment_id: "asc" },
    include: STATE_INCLUDE,
  });
}

export function count(where) {
  return prisma.roadSegment.count({ where });
}

export function findById(segment_id) {
  return prisma.roadSegment.findUnique({
    where: { segment_id },
    include: STATE_INCLUDE,
  });
}

// segment_state.segment_id is the PK (1:1), so "update" is really an
// upsert — most segments have no state row until something disrupts them.
export function upsertState(segment_id, data) {
  return prisma.segmentState.upsert({
    where: { segment_id },
    create: { segment_id, ...data },
    update: data,
  });
}
