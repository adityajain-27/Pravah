import { Prisma } from "@prisma/client";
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
