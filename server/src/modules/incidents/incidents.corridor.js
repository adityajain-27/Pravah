/**
 * Minimal Type-A Corridor Extractor & Segment Resolver for Web Disruption Logging.
 *
 * Strictly supports the pattern:
 *   "<disaster_name> on <road_name> between <A> and <B>"
 * where <disaster_name> is one of: Landslide, Construction, Traffic.
 *
 * Resolves exact road_segments along the highway corridor between A and B
 * (excluding endpoint town junctions so detour branches remain open) without
 * any wide area buffers.
 */

const GAZETTEER_FALLBACK = {
  bomdila: { name: "Bomdila", lat: 27.2648, lon: 92.4247 },
  dirang: { name: "Dirang", lat: 27.3592, lon: 92.2405 },
  itanagar: { name: "Itanagar", lat: 27.0844, lon: 93.6053 },
  tawang: { name: "Tawang", lat: 27.5861, lon: 91.8594 },
  bhalukpong: { name: "Bhalukpong", lat: 27.0108, lon: 92.6347 },
  tezpur: { name: "Tezpur", lat: 26.6528, lon: 92.7926 },
  guwahati: { name: "Guwahati", lat: 26.1445, lon: 91.7362 },
  nagaon: { name: "Nagaon", lat: 26.3464, lon: 92.6840 },
  jorhat: { name: "Jorhat", lat: 26.7509, lon: 94.2037 },
  dibrugarh: { name: "Dibrugarh", lat: 27.4728, lon: 94.9120 },
  silchar: { name: "Silchar", lat: 24.8333, lon: 92.7789 },
  shillong: { name: "Shillong", lat: 25.5788, lon: 91.8933 },
  kohima: { name: "Kohima", lat: 25.6751, lon: 94.1086 },
  imphal: { name: "Imphal", lat: 24.8170, lon: 93.9368 },
  aizawl: { name: "Aizawl", lat: 23.7271, lon: 92.7176 },
  agartala: { name: "Agartala", lat: 23.8315, lon: 91.2868 },
  diphu: { name: "Diphu", lat: 25.8429, lon: 93.4313 },
  dimapur: { name: "Dimapur", lat: 25.9091, lon: 93.7266 },
  bongaigaon: { name: "Bongaigaon", lat: 26.4769, lon: 90.5583 },
  pasighat: { name: "Pasighat", lat: 28.0619, lon: 95.3260 },
  ziro: { name: "Ziro", lat: 27.5449, lon: 93.8197 },
};

/**
 * Strictly parses:
 *   "<disaster_name> on <road_name> between <A> and <B>"
 * Example:
 *   "Landslide on NH-27 between Guwahati and Nagaon"
 *   "Construction on NH-13 between Bhalukpong and Bomdila"
 *   "Traffic on NH-6 between Guwahati and Shillong"
 */
export function extractCorridorSpec(text) {
  const t = String(text || "").trim();
  if (!t) return null;

  const pattern =
    /^\s*(landslide|construction|traffic)\s+on\s+([A-Za-z0-9-]+)\s+between\s+([A-Za-z0-9\s'.-]+?)\s+and\s+([A-Za-z0-9\s'.-]+?)\s*$/i;
  const match = t.match(pattern);
  if (!match) return null;

  const disasterType = match[1].trim().toLowerCase();
  const rawRoad = match[2].trim().toUpperCase();
  const hwNorm = rawRoad.replace(/^(NH|SH)(\d+[A-Z]?)$/i, "$1-$2");
  const landmarkA = match[3].trim();
  const landmarkB = match[4].trim();

  if (!landmarkA || !landmarkB) return null;

  return {
    disaster_type: disasterType,
    highway_ref: hwNorm,
    landmark_a: landmarkA,
    landmark_b: landmarkB,
  };
}

/**
 * Resolves a landmark name to { lat, lon, matched_name, provider } using:
 *   1. Built-in verified NER gazetteer (fast, exact town coordinates)
 *   2. PostGIS gazetteer materialized view
 *   3. PostGIS settlements table
 */
export async function geocodeLandmark(db, landmarkName) {
  const cleanName = String(landmarkName || "").trim();
  if (!cleanName) return null;

  // 1. Check verified NER towns dictionary first so major towns never resolve to an obscure hamlet
  const fallbackHit = GAZETTEER_FALLBACK[cleanName.toLowerCase()];
  if (fallbackHit) {
    return {
      lat: fallbackHit.lat,
      lon: fallbackHit.lon,
      matched_name: fallbackHit.name,
      provider: "ner_gazetteer",
    };
  }

  const pattern = `%${cleanName}%`;

  // 2. Query PostGIS gazetteer view
  try {
    const rows = await db.$queryRaw`
      SELECT name, ST_Y(geom)::float8 AS lat, ST_X(geom)::float8 AS lon
      FROM gazetteer
      WHERE geom IS NOT NULL
        AND (
          to_tsvector('simple', COALESCE(name, '')) @@ plainto_tsquery('simple', ${cleanName})
          OR name ILIKE ${pattern}
        )
      ORDER BY
        CASE WHEN LOWER(name) = LOWER(${cleanName}) THEN 1 ELSE 0 END DESC,
        ts_rank(to_tsvector('simple', COALESCE(name, '')), plainto_tsquery('simple', ${cleanName})) DESC
      LIMIT 1
    `;
    if (rows[0]?.lat != null && rows[0]?.lon != null) {
      return {
        lat: Number(rows[0].lat),
        lon: Number(rows[0].lon),
        matched_name: rows[0].name,
        provider: "db_gazetteer",
      };
    }
  } catch {
    // Fall through to settlements table
  }

  // 3. Query settlements table
  try {
    const rows = await db.$queryRaw`
      SELECT name, ST_Y(geom)::float8 AS lat, ST_X(geom)::float8 AS lon
      FROM settlements
      WHERE geom IS NOT NULL
        AND name ILIKE ${pattern}
      ORDER BY
        CASE WHEN LOWER(name) = LOWER(${cleanName}) THEN 1 ELSE 0 END DESC,
        population DESC NULLS LAST
      LIMIT 1
    `;
    if (rows[0]?.lat != null && rows[0]?.lon != null) {
      return {
        lat: Number(rows[0].lat),
        lon: Number(rows[0].lon),
        matched_name: rows[0].name,
        provider: "db_settlements",
      };
    }
  } catch {
    // No match
  }

  return null;
}

/**
 * Resolves the exact road_segments on the highway corridor between ptA and ptB:
 * 1. Queries baseline OSRM route between ptA and ptB (with annotations=true & geometries=geojson).
 * 2. Clips to the interior [15%, 85%] of the corridor so endpoint town junctions remain open
 *    for detour branching and urban street grids in ptA/ptB are never touched.
 * 3. Matches road_segments directly via segment_osm_nodes (exact OSM node ID match) or within
 *    25 meters of the clipped highway centerline.
 */
export async function segmentsAlongHighwayCorridor(db, { ptA, ptB }) {
  if (!ptA || !ptB) {
    return { segments: [], resolution_mode: "missing_endpoints" };
  }

  const latA = Number(ptA.lat);
  const lonA = Number(ptA.lon);
  const latB = Number(ptB.lat);
  const lonB = Number(ptB.lon);
  const coords = `${lonA},${latA};${lonB},${latB}`;

  const osrmUrls = [
    `https://routing.openstreetmap.de/routed-car/route/v1/driving/${coords}?overview=full&geometries=geojson&annotations=true&alternatives=false`,
    `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&annotations=true&alternatives=false`,
  ];

  let routeObj = null;
  for (const url of osrmUrls) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (res.ok) {
        const data = await res.json();
        if (data?.routes?.[0]) {
          routeObj = data.routes[0];
          break;
        }
      }
    } catch {
      // Try next OSRM provider
    }
  }

  // 1. Primary: Exact OSM node ID lookup in segment_osm_nodes for the interior [15%, 85%] of the corridor
  const allNodes = routeObj?.legs?.[0]?.annotation?.nodes;
  if (Array.isArray(allNodes) && allNodes.length >= 4) {
    const startIdx = Math.max(1, Math.floor(allNodes.length * 0.15));
    const endIdx = Math.min(allNodes.length - 1, Math.ceil(allNodes.length * 0.85));
    const interiorNodes = allNodes.slice(startIdx, endIdx).map((n) => BigInt(n));

    if (interiorNodes.length >= 2) {
      const nodeRows = await db.$queryRaw`
        WITH matched_seg_ids AS (
          SELECT son.segment_id
          FROM segment_osm_nodes son
          WHERE son.osm_node_id = ANY(${interiorNodes}::bigint[])
          GROUP BY son.segment_id
          HAVING COUNT(*) >= 2
        )
        SELECT
          rs.segment_id::text AS segment_id,
          rs.source_node::text AS source_node,
          rs.target_node::text AS target_node,
          rs.name,
          rs.highway,
          rs.base_speed::float8 AS base_speed,
          rs.current_speed::float8 AS current_speed,
          COALESCE(ST_Y(ST_StartPoint(rs.geom)), ST_Y(ST_Centroid(rs.geom)))::float8 AS start_lat,
          COALESCE(ST_X(ST_StartPoint(rs.geom)), ST_X(ST_Centroid(rs.geom)))::float8 AS start_lon,
          COALESCE(ST_Y(ST_EndPoint(rs.geom)), ST_Y(ST_Centroid(rs.geom)))::float8 AS end_lat,
          COALESCE(ST_X(ST_EndPoint(rs.geom)), ST_X(ST_Centroid(rs.geom)))::float8 AS end_lon
        FROM road_segments rs
        JOIN matched_seg_ids m ON m.segment_id = rs.segment_id
        ORDER BY rs.segment_id ASC
      `;
      if (nodeRows.length > 0) {
        return { segments: nodeRows, resolution_mode: "osrm_corridor_osm_nodes_15_85" };
      }
    }
  }

  // 2. Secondary: 25m snap to interior [15%, 85%] of the highway LineString geometry
  const geom = routeObj?.geometry;
  if (geom && geom.type === "LineString" && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
    const routeGeomJson = JSON.stringify(geom);
    const geomRows = await db.$queryRaw`
      WITH full_route AS (
        SELECT ST_SetSRID(ST_GeomFromGeoJSON(${routeGeomJson}), 4326) AS geom
      ),
      slice AS (
        SELECT ST_LineSubstring(geom, 0.15, 0.85) AS geom
          FROM full_route
      )
      SELECT
        rs.segment_id::text AS segment_id,
        rs.source_node::text AS source_node,
        rs.target_node::text AS target_node,
        rs.name,
        rs.highway,
        rs.base_speed::float8 AS base_speed,
        rs.current_speed::float8 AS current_speed,
        COALESCE(ST_Y(ST_StartPoint(rs.geom)), ST_Y(ST_Centroid(rs.geom)))::float8 AS start_lat,
        COALESCE(ST_X(ST_StartPoint(rs.geom)), ST_X(ST_Centroid(rs.geom)))::float8 AS start_lon,
        COALESCE(ST_Y(ST_EndPoint(rs.geom)), ST_Y(ST_Centroid(rs.geom)))::float8 AS end_lat,
        COALESCE(ST_X(ST_EndPoint(rs.geom)), ST_X(ST_Centroid(rs.geom)))::float8 AS end_lon
      FROM road_segments rs, slice s
      WHERE rs.geom IS NOT NULL
        AND rs.geom && ST_Expand(s.geom, 0.01)
        AND ST_DWithin(rs.geom::geography, s.geom::geography, 25)
      ORDER BY ST_LineLocatePoint(s.geom, ST_Centroid(rs.geom)) ASC
    `;
    if (geomRows.length > 0) {
      return { segments: geomRows, resolution_mode: "osrm_centerline_25m_slice" };
    }
  }

  return { segments: [], resolution_mode: "no_corridor_segments_found" };
}
