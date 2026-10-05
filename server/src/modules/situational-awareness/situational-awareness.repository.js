import prisma from "../../config/database.js";

// SupplyGap has no geometry column — every field here is a normal typed
// column, so this half uses the typed Prisma client, same reasoning as
// notification.repository.js's note on Notification.
export async function listSupplyGaps({ zone_id, severity, is_cut_off }) {
  const where = {
    ...(zone_id !== undefined && { zone_id }),
    ...(severity && { severity }),
    ...(is_cut_off !== undefined && { is_cut_off }),
  };

  return prisma.supplyGap.findMany({
    where,
    orderBy: [{ severity: "desc" }, { stock_days_remaining: "asc" }],
    include: { zone: { select: { zone_id: true, name: true, level: true } } },
  });
}

// road_segments.geom is Unsupported() — $queryRaw, same as
// infrastructure/roads/road.repository.js. "Most-disrupted corridors":
// group by road name (a corridor is usually one named road spanning many
// segments) rather than listing individual segment rows — a named highway
// with 6 soft_avoid segments is one bottleneck story, not six.
//
// Severity ranking is a CASE, not an ORDER BY on the enum directly —
// Postgres enums sort by DECLARATION order (open, soft_avoid, heavy_avoid,
// impassable, per schema.prisma), which happens to match worst-first when
// reversed, but that's incidental to the enum's declaration order, not a
// property to depend on. Spelling it out here is one line longer and
// doesn't silently break if the enum is ever reordered.
export async function bottlenecks({ limit }) {
  return prisma.$queryRaw`
    SELECT s.name,
           s.zone_id,
           COUNT(*)::int AS disrupted_segment_count,
           MAX(CASE st.status
                 WHEN 'impassable'  THEN 4
                 WHEN 'heavy_avoid' THEN 3
                 WHEN 'soft_avoid'  THEN 2
                 ELSE 1
               END) AS worst_severity_rank,
           MODE() WITHIN GROUP (ORDER BY st.status) AS most_common_status,
           AVG(st.confidence)::float8 AS avg_confidence,
           ARRAY_AGG(s.segment_id::text) AS segment_ids
      FROM road_segments s
      JOIN segment_state st USING (segment_id)
     WHERE st.status != 'open' AND s.name IS NOT NULL
     GROUP BY s.name, s.zone_id
     ORDER BY worst_severity_rank DESC, disrupted_segment_count DESC
     LIMIT ${limit}
  `;
}

// `districts` is the precomputed cache: ai_server/analysis_engine/
// dist_connectivity.py upserts connectivity + internal_connectivity for
// every NER district every 30 minutes. This function only READS it — it
// never computes anything inside a request.
//
// `connectivity` is the Prisma filter for the connectivity column
// ({ lt }, { gte }, { lte }, or a merge of them) built by the service.
// At most 125 rows, so ordering/limiting is done in the service where the
// composite index is known.
export async function listDistricts({ zone_id, state_name, connectivity }) {
  const where = {
    ...(zone_id !== undefined && { district_id: zone_id }),
    ...(state_name && { state_name: { equals: state_name, mode: "insensitive" } }),
    ...(connectivity && { connectivity }),
  };

  return prisma.district.findMany({
    where,
    select: {
      district_id: true,
      name: true,
      state_name: true,
      hq_lon: true,
      hq_lat: true,
      baseline_duration_s: true,
      connectivity: true,
      internal_connectivity: true,
      computed_at: true,
    },
    orderBy: { name: "asc" },
  });
}

// Supply gaps for a set of districts — used by /accessibility to say
// *what* is short in a poorly-accessible district, not just the score.
export async function listSupplyGapsForZones(zoneIds) {
  if (!zoneIds.length) return [];
  return prisma.supplyGap.findMany({
    where: { zone_id: { in: zoneIds } },
    select: {
      zone_id: true,
      commodity_type: true,
      severity: true,
      is_cut_off: true,
      stock_days_remaining: true,
    },
  });
}
