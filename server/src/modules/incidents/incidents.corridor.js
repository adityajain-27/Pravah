/**
 * Ported from ai_server/field_report_processor/app/multimodal.py
 * and ai_server/field_report_processor/app/db.py so web dashboard disruption
 * logging resolves Type-A highway corridors inside the Express backend without
 * sending requests to FRP.
 */

// Offline high-frequency NER locations fallback (from multimodal.py#GAZETTEER + key NER hubs)
const GAZETTEER_FALLBACK = {
  bomdila: { name: "Bomdila", category: "TOWN", lat: 27.2648, lon: 92.4247 },
  dirang: { name: "Dirang", category: "TOWN", lat: 27.3592, lon: 92.2405 },
  itanagar: { name: "Itanagar", category: "TOWN", lat: 27.0844, lon: 93.6053 },
  naharlagun: { name: "Naharlagun", category: "TOWN", lat: 27.1047, lon: 93.6952 },
  tawang: { name: "Tawang", category: "TOWN", lat: 27.5861, lon: 91.8594 },
  sela: { name: "Sela Pass", category: "PASS", lat: 27.5033, lon: 92.1044 },
  jang: { name: "Jang", category: "TOWN", lat: 27.5754, lon: 91.9808 },
  bhalukpong: { name: "Bhalukpong", category: "TOWN", lat: 27.0108, lon: 92.6347 },
  ziro: { name: "Ziro", category: "TOWN", lat: 27.5449, lon: 93.8197 },
  pasighat: { name: "Pasighat", category: "TOWN", lat: 28.0619, lon: 95.3260 },
  roing: { name: "Roing", category: "TOWN", lat: 28.1433, lon: 95.8375 },
  tezpur: { name: "Tezpur", category: "TOWN", lat: 26.6528, lon: 92.7926 },
  guwahati: { name: "Guwahati", category: "TOWN", lat: 26.1445, lon: 91.7362 },
  dispur: { name: "Dispur", category: "TOWN", lat: 26.1433, lon: 91.7898 },
  khanapara: { name: "Khanapara", category: "JUNCTION", lat: 26.1205, lon: 91.8224 },
  jorabat: { name: "Jorabat", category: "JUNCTION", lat: 26.0987, lon: 91.8658 },
  nongpoh: { name: "Nongpoh", category: "TOWN", lat: 25.9023, lon: 91.8790 },
  umiam: { name: "Umiam", category: "TOWN", lat: 25.6761, lon: 91.9036 },
  nagaon: { name: "Nagaon", category: "TOWN", lat: 26.3464, lon: 92.6840 },
  kaziranga: { name: "Kaziranga", category: "TOWN", lat: 26.5775, lon: 93.1711 },
  bokakhat: { name: "Bokakhat", category: "TOWN", lat: 26.6305, lon: 93.5966 },
  golaghat: { name: "Golaghat", category: "TOWN", lat: 26.5126, lon: 93.9623 },
  jorhat: { name: "Jorhat", category: "TOWN", lat: 26.7509, lon: 94.2037 },
  sivasagar: { name: "Sivasagar", category: "TOWN", lat: 26.9826, lon: 94.6425 },
  dibrugarh: { name: "Dibrugarh", category: "TOWN", lat: 27.4728, lon: 94.9120 },
  tinsukia: { name: "Tinsukia", category: "TOWN", lat: 27.4886, lon: 95.3558 },
  lakhimpur: { name: "North Lakhimpur", category: "TOWN", lat: 27.2360, lon: 94.1036 },
  dhemaji: { name: "Dhemaji", category: "TOWN", lat: 27.4811, lon: 94.5573 },
  silchar: { name: "Silchar", category: "TOWN", lat: 24.8333, lon: 92.7789 },
  badarpur: { name: "Badarpur", category: "TOWN", lat: 24.8698, lon: 92.5621 },
  karimganj: { name: "Karimganj", category: "TOWN", lat: 24.8649, lon: 92.3554 },
  haflong: { name: "Haflong", category: "TOWN", lat: 25.1780, lon: 93.0180 },
  lumding: { name: "Lumding", category: "TOWN", lat: 25.7524, lon: 93.1725 },
  shillong: { name: "Shillong", category: "TOWN", lat: 25.5788, lon: 91.8933 },
  cherrapunji: { name: "Cherrapunji", category: "TOWN", lat: 25.2702, lon: 91.7323 },
  sohra: { name: "Sohra", category: "TOWN", lat: 25.2702, lon: 91.7323 },
  dawki: { name: "Dawki", category: "TOWN", lat: 25.1840, lon: 92.0187 },
  jowai: { name: "Jowai", category: "TOWN", lat: 25.4428, lon: 92.1967 },
  tura: { name: "Tura", category: "TOWN", lat: 25.5142, lon: 90.2036 },
  dimapur: { name: "Dimapur", category: "TOWN", lat: 25.9091, lon: 93.7266 },
  kohima: { name: "Kohima", category: "TOWN", lat: 25.6751, lon: 94.1086 },
  imphal: { name: "Imphal", category: "TOWN", lat: 24.8170, lon: 93.9368 },
  churachandpur: { name: "Churachandpur", category: "TOWN", lat: 24.3333, lon: 93.6833 },
  ukhrul: { name: "Ukhrul", category: "TOWN", lat: 25.0968, lon: 94.3617 },
  aizawl: { name: "Aizawl", category: "TOWN", lat: 23.7271, lon: 92.7176 },
  lunglei: { name: "Lunglei", category: "TOWN", lat: 22.8896, lon: 92.7495 },
  agartala: { name: "Agartala", category: "TOWN", lat: 23.8315, lon: 91.2868 },
  dharmanagar: { name: "Dharmanagar", category: "TOWN", lat: 24.3735, lon: 92.1648 },
  diphu: { name: "Diphu", category: "TOWN", lat: 25.8429, lon: 93.4313 },
  gangtok: { name: "Gangtok", category: "TOWN", lat: 27.3389, lon: 98.6065 },
  rangpo: { name: "Rangpo", category: "TOWN", lat: 27.1751, lon: 88.5326 },
  bongaigaon: { name: "Bongaigaon", category: "TOWN", lat: 26.4769, lon: 90.5582 },
  nalbari: { name: "Nalbari", category: "TOWN", lat: 26.4446, lon: 91.4411 },
  barpeta: { name: "Barpeta", category: "TOWN", lat: 26.3216, lon: 91.0040 },
  mangaldoi: { name: "Mangaldoi", category: "TOWN", lat: 26.4426, lon: 92.0298 },
};

/**
 * Strips leading/trailing hazard keywords, highway refs, and stop-word clauses
 * from an extracted landmark candidate so Gazetteer geocoding receives a clean place name.
 */
function cleanLandmarkCandidate(raw) {
  if (!raw) return null;
  let s = String(raw).trim();

  // Strip embedded highway references (e.g. "on NH-13", "along NH 27", "NH-13")
  s = s.replace(/\b(?:on|along|at|via|of)?\s*(?:National\s+Highway|State\s+Highway|Asian\s+Highway|(?:NH|SH|AH))(?:[\s./:-]|No\.?\s*)*\d+[A-Z]?\b/gi, " ");

  // Strip trailing descriptive clauses ("due to ...", "caused by ...", "after ...", "blocking ...")
  s = s.replace(
    /\s+(?:due\s+to|because\s+of|caused\s+by|following|after|with|where|which|blocking|blocked|closed|impassable|submerged|under\s+water|stretch|section|corridor|highway|road|route|area|region|district|sector|zone)\b.*$/i,
    "",
  );

  // Strip leading hazard / preposition words ("landslide at", "heavy traffic near", "flood in", "from", "between")
  s = s.replace(
    /^(?:heavy|severe|massive|major|minor|active|ongoing|reported|fresh|new)?\s*(?:landslide|mudslide|rockfall|flood|flooding|waterlogging|inundation|construction|roadwork|road\s+work|repair|maintenance|traffic|congestion|jam|snarl|blockage|roadblock|closure|disruption|incident|accident)?\s*(?:on|along|at|in|near|between|from|around|outside|towards|past|by|of|the)?\s+/i,
    "",
  );

  // Strip trailing standalone generic road/status words
  s = s.replace(/\s+(?:stretch|section|corridor|road|highway|route|bypass|bridge|blocked|closed|jam|traffic|flood|landslide|construction)$/i, "");

  s = s.replace(/^[,.;:\-–—\s]+|[,.;:\-–—\s]+$/g, "").trim();
  if (!s || s.length < 2) return null;
  // Reject if the remaining token is purely a generic hazard or road word
  if (/^(?:nh|sh|ah|road|highway|landslide|flood|traffic|construction|congestion|blocked|closed)$/i.test(s)) {
    return null;
  }
  return s;
}

/**
 * Extract Type A corridor reference and boundary landmarks purely from report text.
 *
 * Understands multiple natural phrasing patterns:
 *   1. 'Landslide on NH-13 between Bomdila and Dirang' / 'between A & B' / 'between A - B'
 *   2. 'Flood from Guwahati to Nagaon on NH-27' / 'from A towards/till/until B'
 *   3. 'Construction on NH-10 connecting Gangtok and Rangpo' / 'linking A with B'
 *   4. 'Traffic on NH-27 Jorabat to Khanapara' / 'NH-13 Bomdila - Dirang landslide'
 *   5. 'Bomdila to Dirang stretch on NH-13'
 *   6. Single landmark pinpoint: 'Construction on NH-13 at Dirang' / 'near/in/around/past <A>'
 */
export function extractCorridorSpec(text, metadata = {}) {
  const meta = metadata || {};
  const t = String(text || "").trim();

  // 1. Extract Highway Reference (NH-13, NH 13, NH/13, NH No. 13, SH-4, AH-1, etc.)
  let hwRef = meta.highway_ref || meta.road_ref || meta.highway || null;
  if (!hwRef && t) {
    const hwMatch = t.match(
      /\b(?:National\s+Highway|State\s+Highway|Asian\s+Highway|(?:NH|SH|AH))(?:[\s./:-]|No\.?\s*)*(\d+[A-Z]?)\b/i,
    );
    if (hwMatch) {
      let prefix = "NH";
      if (/\b(?:State\s+Highway|SH)\b/i.test(hwMatch[0])) prefix = "SH";
      else if (/\b(?:Asian\s+Highway|AH)\b/i.test(hwMatch[0])) prefix = "AH";
      hwRef = `${prefix}-${hwMatch[1].toUpperCase()}`;
    }
  }

  let lmA = cleanLandmarkCandidate(meta.from_landmark || meta.landmark_a || null);
  let lmB = cleanLandmarkCandidate(meta.to_landmark || meta.landmark_b || null);

  // Strip highway reference and trailing causal clauses ("due to ...", "because of ...")
  // from a working copy of text so "NH-13" or "due to rain" isn't mistaken for a "<A> to/- <B>" pair
  const textWithoutHw = t
    .replace(/\b(?:on|along|at|via|in)?\s*(?:National\s+Highway|State\s+Highway|Asian\s+Highway|(?:NH|SH|AH))(?:[\s./:-]|No\.?\s*)*\d+[A-Z]?\b/gi, " ")
    .replace(/\s+(?:due\s+to|because\s+of|caused\s+by|owing\s+to|following|after)\b.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  const CLAUSE_END = "(?:[.,;]|\\s+(?:on|along|due|because|caused|after|following|where|blocking|blocked|closed|with)|$)";

  if (!(lmA && lmB) && textWithoutHw) {
    // Pattern 1: 'between <A> and/to/&/- <B>'
    const betweenMatch = textWithoutHw.match(
      new RegExp(`\\bbetween\\s+([A-Za-z][A-Za-z0-9\\s'.]{1,40}?)\\s*(?:\\band\\b|\\bto\\b|&|–|—|->|-)\\s*([A-Za-z][A-Za-z0-9\\s'.]{1,40}?)${CLAUSE_END}`, "i"),
    );
    if (betweenMatch) {
      lmA = lmA || cleanLandmarkCandidate(betweenMatch[1]);
      lmB = lmB || cleanLandmarkCandidate(betweenMatch[2]);
    }

    // Pattern 2: 'from <A> to/towards/till/until/- <B>'
    if (!(lmA && lmB)) {
      const fromToMatch = textWithoutHw.match(
        new RegExp(`\\bfrom\\s+([A-Za-z][A-Za-z0-9\\s'.]{1,40}?)\\s*(?:\\bto\\b|\\btowards?\\b|\\btill\\b|\\buntil\\b|–|—|->|-)\\s*([A-Za-z][A-Za-z0-9\\s'.]{1,40}?)${CLAUSE_END}`, "i"),
      );
      if (fromToMatch) {
        lmA = lmA || cleanLandmarkCandidate(fromToMatch[1]);
        lmB = lmB || cleanLandmarkCandidate(fromToMatch[2]);
      }
    }

    // Pattern 3: 'connecting / linking <A> and/to/with/& <B>'
    if (!(lmA && lmB)) {
      const connectMatch = textWithoutHw.match(
        new RegExp(`\\b(?:connecting|linking)\\s+([A-Za-z][A-Za-z0-9\\s'.]{1,40}?)\\s*(?:\\band\\b|\\bto\\b|\\bwith\\b|&|–|—|-)\\s*([A-Za-z][A-Za-z0-9\\s'.]{1,40}?)${CLAUSE_END}`, "i"),
      );
      if (connectMatch) {
        lmA = lmA || cleanLandmarkCandidate(connectMatch[1]);
        lmB = lmB || cleanLandmarkCandidate(connectMatch[2]);
      }
    }

    // Pattern 4: Bare '<A> to/towards <B>' or '<A> - <B>' / '<A> – <B>' / '<A> -> <B>'
    if (!(lmA && lmB)) {
      const bareToMatch = textWithoutHw.match(
        new RegExp(`(?:^|\\b(?:on|along|at|in|near|stretch|section|corridor|road|route)\\s+)([A-Za-z][A-Za-z0-9\\s'.]{1,35}?)\\s+(?:to|towards|->|–|—|-)\\s+([A-Za-z][A-Za-z0-9\\s'.]{1,35}?)${CLAUSE_END}`, "i"),
      ) || textWithoutHw.match(
        new RegExp(`\\b([A-Z][a-zA-Z]+(?:\\s+[A-Z][a-zA-Z]+)?)\\s*(?:\\bto\\b|\\btowards\\b|->|–|—|\\s-\\s)\\s*([A-Z][a-zA-Z]+(?:\\s+[A-Z][a-zA-Z]+)?)${CLAUSE_END}`),
      );
      if (bareToMatch) {
        const candA = cleanLandmarkCandidate(bareToMatch[1]);
        const candB = cleanLandmarkCandidate(bareToMatch[2]);
        if (candA && candB) {
          lmA = lmA || candA;
          lmB = lmB || candB;
        }
      }
    }

    // Pattern 5: Single landmark 'at/in/near/outside/around/past/before/after/towards <A>'
    if (!lmA) {
      const nearMatch = textWithoutHw.match(
        new RegExp(`\\b(?:at|in|near|outside|around|past|before|after|towards|by)\\s+([A-Za-z][A-Za-z0-9\\s'.-]{1,40}?)${CLAUSE_END}`, "i"),
      );
      if (nearMatch) {
        lmA = cleanLandmarkCandidate(nearMatch[1]);
      }
    }
  }

  if (hwRef || (lmA && lmB) || lmA) {
    return {
      highway_ref: hwRef,
      landmark_a: lmA,
      landmark_b: lmB,
    };
  }
  return null;
}

/**
 * Search the unified gazetteer materialized view (settlements, transport, POIs)
 * using text ranking to find { lat, lon } coordinates for a landmark
 * (ported from db.py#geocode_landmark).
 */
export async function geocodeLandmark(db, landmarkName) {
  const cleanName = String(landmarkName || "").trim();
  if (!cleanName) return null;

  const pattern = `%${cleanName}%`;

  // 1. Query PostGIS gazetteer materialized view
  try {
    const rows = await db.$queryRaw`
      SELECT
        name,
        ST_Y(geom)::float8 AS lat,
        ST_X(geom)::float8 AS lon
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
    if (rows[0] && rows[0].lat != null && rows[0].lon != null) {
      return {
        lat: Number(rows[0].lat),
        lon: Number(rows[0].lon),
        matched_name: rows[0].name,
        provider: "db_gazetteer",
      };
    }
  } catch {
    // Fallback if gazetteer view is unavailable in current DB session
  }

  // 2. Fallback to settlements table directly
  try {
    const rows = await db.$queryRaw`
      SELECT
        name,
        ST_Y(geom)::float8 AS lat,
        ST_X(geom)::float8 AS lon
      FROM settlements
      WHERE geom IS NOT NULL
        AND name ILIKE ${pattern}
      ORDER BY
        CASE WHEN LOWER(name) = LOWER(${cleanName}) THEN 1 ELSE 0 END DESC,
        population DESC NULLS LAST
      LIMIT 1
    `;
    if (rows[0] && rows[0].lat != null && rows[0].lon != null) {
      return {
        lat: Number(rows[0].lat),
        lon: Number(rows[0].lon),
        matched_name: rows[0].name,
        provider: "db_settlements",
      };
    }
  } catch {
    // Fall through to in-memory GAZETTEER_FALLBACK
  }

  // 3. Built-in GAZETTEER dictionary fallback (from multimodal.py)
  const hit = GAZETTEER_FALLBACK[cleanName.toLowerCase()];
  if (hit && hit.lat != null && hit.lon != null) {
    return {
      lat: hit.lat,
      lon: hit.lon,
      matched_name: hit.name,
      provider: "rule_gazetteer_fallback",
    };
  }

  return null;
}

/**
 * Type A resolution (ported from db.py#segments_along_highway_corridor):
 * Finds road_segments belonging to a named highway/road corridor (e.g. 'NH 13', 'NH-13')
 * between two geocoded landmarks (ptA, ptB) using PostGIS ST_LineLocatePoint & ST_LineSubstring.
 *
 * Uses a geometry bounding-box pre-filter (`rs.geom && ST_Expand(...)`) on every query so
 * PostgreSQL always hits the GiST index `idx_road_segments_geom` instead of seq-scanning 599k rows.
 */
export async function segmentsAlongHighwayCorridor(
  db,
  { highwayRef, ptA = null, ptB = null, pinpointPt = null, pinpointRadiusM = 2500 },
) {
  const rawRef = String(highwayRef || "").trim();
  const cleanSpace = rawRef.replace(/-/g, " ").trim();
  const cleanDash = rawRef.replace(/\s+/g, "-").trim();
  const cleanCompact = rawRef.replace(/[-\s]+/g, "").trim();

  const patSpace = `%${cleanSpace}%`;
  const patDash = `%${cleanDash}%`;
  const patCompact = `%${cleanCompact}%`;

  const hasHighwayFilter = Boolean(rawRef);

  // Case 1: Two endpoints (Landmark A and Landmark B)
  if (ptA && ptB) {
    const latA = Number(ptA.lat);
    const lonA = Number(ptA.lon);
    const latB = Number(ptB.lat);
    const lonB = Number(ptB.lon);

    // 1A. Exact FRP topological ST_LineMerge + ST_LineLocatePoint + ST_LineSubstring query.
    if (hasHighwayFilter) {
      try {
        const rows = await db.$queryRaw`
          WITH axis AS (
            SELECT ST_SetSRID(
              ST_MakeLine(ST_MakePoint(${lonA}, ${latA}), ST_MakePoint(${lonB}, ${latB})),
              4326
            ) AS line_geom
          ),
          matching_segs AS (
            SELECT rs.segment_id, rs.source_node, rs.target_node, rs.name, rs.highway,
                   rs.base_speed, rs.current_speed, rs.geom
              FROM road_segments rs, axis a
             WHERE rs.geom IS NOT NULL
               AND rs.geom && ST_Expand(a.line_geom, 0.25)
               AND (
                 rs.name ILIKE ${patSpace}
                 OR rs.name ILIKE ${patDash}
                 OR rs.name ILIKE ${patCompact}
                 OR rs.highway ILIKE ${patSpace}
                 OR rs.highway ILIKE ${patDash}
               )
          ),
          corridor AS (
            SELECT ST_LineMerge(ST_UnaryUnion(ST_Collect(geom))) AS full_line
              FROM matching_segs
          ),
          bounds AS (
            SELECT
              LEAST(
                ST_LineLocatePoint(full_line, ST_SetSRID(ST_MakePoint(${lonA}, ${latA}), 4326)),
                ST_LineLocatePoint(full_line, ST_SetSRID(ST_MakePoint(${lonB}, ${latB}), 4326))
              ) AS frac_start,
              GREATEST(
                ST_LineLocatePoint(full_line, ST_SetSRID(ST_MakePoint(${lonA}, ${latA}), 4326)),
                ST_LineLocatePoint(full_line, ST_SetSRID(ST_MakePoint(${lonB}, ${latB}), 4326))
              ) AS frac_end,
              full_line
            FROM corridor
            WHERE full_line IS NOT NULL
              AND ST_GeometryType(full_line) = 'ST_LineString'
          ),
          slice AS (
            SELECT ST_LineSubstring(full_line, frac_start, frac_end) AS geom
              FROM bounds
             WHERE frac_start < frac_end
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
          FROM matching_segs rs, slice s
          WHERE ST_Intersects(rs.geom, s.geom)
          ORDER BY rs.segment_id ASC
        `;
        if (rows.length > 0) {
          return { segments: rows, resolution_mode: "frp_topological_line_substring" };
        }
      } catch {
        // Fall through to MultiLineString-safe corridor projection below
      }

      // 1B. MultiLineString-safe highway corridor slice between ptA and ptB:
      // Uses > 0.001 AND < 0.999 on ST_LineLocatePoint so segments outside the [ptA, ptB] span
      // (which clamp to 0.0 or 1.0 in PostGIS) are strictly excluded.
      const multiRows = await db.$queryRaw`
        WITH axis AS (
          SELECT ST_SetSRID(
            ST_MakeLine(
              ST_MakePoint(${lonA}, ${latA}),
              ST_MakePoint(${lonB}, ${latB})
            ),
            4326
          ) AS line_geom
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
        FROM road_segments rs, axis a
        WHERE rs.geom IS NOT NULL
          AND rs.geom && ST_Expand(a.line_geom, 0.15)
          AND (
            rs.name ILIKE ${patSpace}
            OR rs.name ILIKE ${patDash}
            OR rs.name ILIKE ${patCompact}
            OR rs.highway ILIKE ${patSpace}
            OR rs.highway ILIKE ${patDash}
          )
          AND ST_LineLocatePoint(a.line_geom, ST_Centroid(rs.geom)) > 0.001
          AND ST_LineLocatePoint(a.line_geom, ST_Centroid(rs.geom)) < 0.999
          AND ST_DWithin(rs.geom::geography, a.line_geom::geography, 12000)
        ORDER BY ST_LineLocatePoint(a.line_geom, ST_Centroid(rs.geom)) ASC
      `;
      if (multiRows.length > 0) {
        return { segments: multiRows, resolution_mode: "frp_highway_corridor_between_landmarks" };
      }
    }

    // 1C. Fallback when OSM road_segments.name does not carry the NH/SH tag on those ways:
    // Select primary/trunk/secondary highway corridor segments strictly between ptA and ptB.
    const trunkRows = await db.$queryRaw`
      WITH axis AS (
        SELECT ST_SetSRID(
          ST_MakeLine(
            ST_MakePoint(${lonA}, ${latA}),
            ST_MakePoint(${lonB}, ${latB})
          ),
          4326
        ) AS line_geom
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
      FROM road_segments rs, axis a
      WHERE rs.geom IS NOT NULL
        AND rs.geom && ST_Expand(a.line_geom, 0.10)
        AND rs.highway IN ('trunk', 'primary', 'secondary', 'trunk_link', 'primary_link')
        AND ST_LineLocatePoint(a.line_geom, ST_Centroid(rs.geom)) > 0.001
        AND ST_LineLocatePoint(a.line_geom, ST_Centroid(rs.geom)) < 0.999
        AND ST_DWithin(rs.geom::geography, a.line_geom::geography, 5000)
      ORDER BY ST_LineLocatePoint(a.line_geom, ST_Centroid(rs.geom)) ASC
    `;
    if (trunkRows.length > 0) {
      return { segments: trunkRows, resolution_mode: "primary_highway_corridor_between_landmarks" };
    }
  }

  // Case 2: Single landmark / pinpoint along highway
  const singlePt = pinpointPt || ptA || ptB;
  if (singlePt) {
    const lat = Number(singlePt.lat);
    const lon = Number(singlePt.lon);
    const radiusDeg = pinpointRadiusM / 90000;

    if (hasHighwayFilter) {
      const pinRows = await db.$queryRaw`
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
        WHERE rs.geom IS NOT NULL
          AND ST_DWithin(rs.geom, ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326), ${radiusDeg})
          AND (
            rs.name ILIKE ${patSpace}
            OR rs.name ILIKE ${patDash}
            OR rs.name ILIKE ${patCompact}
            OR rs.highway ILIKE ${patSpace}
            OR rs.highway ILIKE ${patDash}
          )
          AND ST_DWithin(
            rs.geom::geography,
            ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography,
            ${pinpointRadiusM}
          )
        ORDER BY ST_Distance(
          rs.geom::geography,
          ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography
        ) ASC
      `;
      if (pinRows.length > 0) {
        return { segments: pinRows, resolution_mode: "frp_highway_pinpoint" };
      }
    }

    const nearestRows = await db.$queryRaw`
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
      WHERE rs.geom IS NOT NULL
        AND ST_DWithin(rs.geom, ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326), ${radiusDeg})
        AND rs.highway IN ('trunk', 'primary', 'secondary', 'trunk_link', 'primary_link')
        AND ST_DWithin(
          rs.geom::geography,
          ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography,
          ${pinpointRadiusM}
        )
      ORDER BY ST_Distance(
        rs.geom::geography,
        ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography
      ) ASC
      LIMIT 15
    `;
    if (nearestRows.length > 0) {
      return { segments: nearestRows, resolution_mode: "primary_highway_pinpoint" };
    }
  }

  return { segments: [], resolution_mode: "none" };
}
