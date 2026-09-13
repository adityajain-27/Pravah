import prisma from "../../config/database.js";

// RouteRequest/RouteGeometry.origin/destination/geom are all Unsupported()
// in schema.prisma — $queryRaw throughout, per prisma/RAW_SQL_NOTES.md §4,
// same pattern as every other geometry-bearing module in this codebase.

// docs/SERVER_PLAN.md §8.6: OSRM answers in OSM node IDs; segment_osm_nodes
// is the join back to our segment_id ("THE ONE UNRECOVERABLE TABLE" per
// schema.prisma's own comment — populated during OSM import, not
// derivable after). nodeIds is the flat traversed-node list from OSRM's
// route annotation; consecutive PAIRS map to a segment, not single nodes.
export async function matchOsmNodesToSegments(nodeIds) {
  if (!nodeIds || nodeIds.length < 2) return [];
  const pairs = [];
  for (let i = 0; i < nodeIds.length - 1; i++) pairs.push(nodeIds[i], nodeIds[i + 1]);

  const rows = await prisma.$queryRaw`
    SELECT DISTINCT segment_id::text AS segment_id
      FROM segment_osm_nodes
     WHERE osm_node_id = ANY(${pairs}::bigint[])
  `;
  return rows.map((r) => BigInt(r.segment_id));
}

// Post-validation: is any segment on this OSRM route currently impassable,
// or does the vehicle violate a height/weight/bridge-load limit on it?
// OSRM's own truck profile handles most of this at request time, but its
// world-view may be minutes stale (§2.2 of PLAN_RECONCILIATION.md), and it
// doesn't know bridge_load_rating_t (our data, not OSM's).
export async function checkViolations(segmentIds, vehicle) {
  if (!segmentIds.length) return [];

  const rows = await prisma.$queryRaw`
    SELECT s.segment_id::text AS segment_id, s.name,
           st.status,
           s.max_height_m::float8 AS max_height_m,
           s.max_weight_t::float8 AS max_weight_t,
           s.bridge_load_rating_t::float8 AS bridge_load_rating_t
      FROM road_segments s
      LEFT JOIN segment_state st USING (segment_id)
     WHERE s.segment_id = ANY(${segmentIds}::bigint[])
       AND (
         st.status = 'impassable'
         OR (${vehicle?.height_m ?? null}::numeric IS NOT NULL AND s.max_height_m IS NOT NULL AND s.max_height_m < ${vehicle?.height_m ?? null})
         OR (${vehicle?.gvw_tonnes ?? null}::numeric IS NOT NULL AND s.max_weight_t IS NOT NULL AND s.max_weight_t < ${vehicle?.gvw_tonnes ?? null})
         OR (${vehicle?.gvw_tonnes ?? null}::numeric IS NOT NULL AND s.bridge_load_rating_t IS NOT NULL AND s.bridge_load_rating_t < ${vehicle?.gvw_tonnes ?? null})
       )
  `;
  return rows;
}

// Freshness patch: pgRouting reads cost LIVE from segment_state, so a
// disruption that landed after OSRM's last osrm-customize run still gets
// avoided. Cost function is Plan.md §7.2's, verbatim — see
// shared/constants/index.js's COST_MULTIPLIER/ML_RISK_WEIGHT (referenced
// inline below since pgr_dijkstra's SQL body can't import JS constants;
// keep the two in sync by hand if they're ever tuned).
export async function dijkstraWithLiveCost(tx, { originLon, originLat, destLon, destLat, gvwTonnes }) {
  const nearestSource = await findNearestNode(tx, originLon, originLat);
  const nearestTarget = await findNearestNode(tx, destLon, destLat);
  if (!nearestSource || !nearestTarget) return { path: [], distance_m: null, duration_s: null };

  // The edge query goes in as a BOUND TEXT PARAMETER, not as a $$...$$
  // dollar-quoted literal. It used to be dollar-quoted with `${gvwTonnes}`
  // inside it, which cannot work: Prisma rewrites `${...}` into a $1/$2
  // placeholder, but inside dollar-quoting that's just characters, so
  // Postgres handed pgRouting an inner query containing a literal "$3" with
  // nothing bound to it — every pgRouting fallback errored out. Since
  // pgr_dijkstra()'s first argument is plain text, binding the whole string
  // is both correct and keeps the outer query parameterised.
  //
  // gvwTonnes is the one value that has to be embedded in that string, so
  // it's coerced to a finite number first — never interpolated raw.
  const bridgeFilter =
    Number.isFinite(gvwTonnes)
      ? `WHERE (s.bridge_load_rating_t IS NULL OR s.bridge_load_rating_t >= ${Number(gvwTonnes)})`
      : "";

  // Every cost input is COALESCE'd because pgr_dijkstra aborts the whole
  // route with "Unexpected Null value in column cost" if a SINGLE edge
  // computes NULL — and in the current import length_m / practical_speed_kmh
  // are NULL for all 599k segments (only geom, base_speed and current_speed
  // came through). Falling back to ST_Length(geom) and the OSRM speed columns
  // keeps the fallback engine usable on the data that actually exists instead
  // of failing closed on every request.
  const edgeQuery = `
    SELECT s.segment_id AS id, s.source_node AS source, s.target_node AS target,
      (COALESCE(s.length_m, ST_Length(s.geom::geography))
        / GREATEST(COALESCE(s.practical_speed_kmh, s.current_speed, s.base_speed, 20), 5))
      * CASE COALESCE(st.status::text, 'open')
          WHEN 'impassable'  THEN 1e9
          WHEN 'heavy_avoid' THEN 12
          WHEN 'soft_avoid'  THEN 3
          ELSE 1 END
      * (1 + 2.0 * COALESCE(st.predicted_risk_24h, 0))
      * (1 + 0.02 * COALESCE(s.avg_slope, 0))                     AS cost,
      -1 AS reverse_cost
    FROM road_segments s
    LEFT JOIN segment_state st USING (segment_id)
    ${bridgeFilter}
  `;

  const rows = await tx.$queryRaw`
    SELECT * FROM pgr_dijkstra(
      ${edgeQuery},
      ${nearestSource}::bigint, ${nearestTarget}::bigint, directed := false
    )
  `;

  if (!rows.length) return { path: [], distance_m: null, duration_s: null };

  const segmentIds = rows.map((r) => r.edge).filter((id) => id != null && id !== -1);
  const totalCost = rows.reduce((sum, r) => sum + Number(r.cost ?? 0), 0);
  // cost = length_m / speed_kmh (times penalty multipliers), which is
  // numerically 1000x hours (length_m and speed_kmh don't share a unit
  // system) — so seconds = cost * 3600 / 1000 = cost * 3.6, not cost*3600.
  return { path: segmentIds.map((id) => BigInt(id)), duration_s: Math.round(totalCost * 3.6) };
}

// Resolves a coordinate to a graph node id for pgr_dijkstra's source/target.
//
// Reads road_segments, NOT road_nodes: migration
// 20260912053457_drop_node_fk_for_gpkg_import made source_node/target_node
// plain OSM node IDs precisely so the GPKG import wouldn't need road_nodes
// pre-populated — and it isn't (0 rows against 599,178 segments). Querying
// road_nodes here therefore returned null every single time, so
// dijkstraWithLiveCost() bailed at its own guard clause and the entire
// pgRouting fallback was dead code: any request OSRM couldn't answer came
// back as a 422 NO_SAFE_ROUTE.
//
// Snap to the nearest segment (GIST-indexed <-> on geom), then take whichever
// of its two endpoints is closer — those endpoint IDs are exactly the node
// space the edge query's source/target columns live in.
async function findNearestNode(tx, lon, lat) {
  const rows = await tx.$queryRaw`
    WITH pt AS (SELECT ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326) AS g),
    nearest AS (
      SELECT s.source_node, s.target_node, s.geom
        FROM road_segments s, pt
       WHERE s.geom IS NOT NULL
         AND s.source_node IS NOT NULL
         AND s.target_node IS NOT NULL
       ORDER BY s.geom <-> pt.g
       LIMIT 1
    )
    SELECT CASE
             WHEN ST_Distance(ST_StartPoint(n.geom)::geography, pt.g::geography)
                  <= ST_Distance(ST_EndPoint(n.geom)::geography, pt.g::geography)
             THEN n.source_node ELSE n.target_node
           END::text AS node_id
      FROM nearest n, pt
  `;
  return rows[0]?.node_id ?? null;
}

// Any segment on this path currently confirmed blocked — surfaced as a
// warning even when pgRouting had no better option (Plan.md §7.2:
// degrading gracefully beats erroring out).
export async function findBlockedOnPath(segmentIds) {
  if (!segmentIds.length) return [];
  const rows = await prisma.$queryRaw`
    SELECT segment_id::text AS segment_id
      FROM segment_state
     WHERE segment_id = ANY(${segmentIds}::bigint[]) AND status = 'impassable'
  `;
  return rows.map((r) => r.segment_id);
}

export async function createRequest(tx, { user_id, origin, destination, priority, engine, distance_km, duration_s }) {
  const rows = await tx.$queryRaw`
    INSERT INTO route_requests (user_id, origin, destination, priority, engine, final_distance_km, final_duration_s)
    VALUES (
      ${user_id ?? null}::uuid,
      ST_SetSRID(ST_MakePoint(${origin.lng}, ${origin.lat}), 4326),
      ST_SetSRID(ST_MakePoint(${destination.lng}, ${destination.lat}), 4326),
      ${priority}::"RoutePriority",
      ${engine}::"RouteEngine",
      ${distance_km ?? null},
      ${duration_s ?? null}
    )
    RETURNING request_id
  `;
  return rows[0].request_id;
}

export async function addGeometry(tx, request_id, geoJsonLineString) {
  await tx.$executeRaw`
    INSERT INTO route_geometries (request_id, geom, is_active)
    VALUES (${request_id}, ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geoJsonLineString)}), 4326), true)
  `;
}

export async function findRequestById(request_id) {
  const rows = await prisma.$queryRaw`
    SELECT r.request_id, r.user_id, r.priority, r.engine,
           r.final_distance_km::float8 AS final_distance_km,
           r.final_duration_s, r.eta_p90, r.created_at,
           ST_AsGeoJSON(r.origin) AS origin, ST_AsGeoJSON(r.destination) AS destination
      FROM route_requests r
     WHERE r.request_id = ${request_id}
     LIMIT 1
  `;
  if (!rows.length) return null;

  const geometries = await prisma.$queryRaw`
    SELECT route_id, is_active, created_at, ST_AsGeoJSON(geom) AS geom
      FROM route_geometries
     WHERE request_id = ${request_id}
     ORDER BY created_at DESC
  `;
  return { ...rows[0], geometries };
}

export function findVehicleById(vehicle_id) {
  return prisma.vehicle.findUnique({
    where: { vehicle_id },
    select: { vehicle_id: true, gvw_tonnes: true, height_m: true, width_m: true },
  });
}
