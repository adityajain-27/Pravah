import * as repo from "./situational-awareness.repository.js";

// ── Tunables ────────────────────────────────────────────────────────
// connectivity = T_base / T_current from Guwahati (0..1). Below this the
// district is reported as effectively cut off.
export const CUT_OFF_THRESHOLD = 0.2;

// dist_connectivity.py runs every 30 min. 90 min = three missed cycles —
// the scheduler is probably off (POST /scheduler/off) or OSRM/DB is down.
export const STALE_AFTER_MINUTES = 90;

// accessibility_index = W_EXTERNAL * connectivity + W_INTERNAL * internal_connectivity
export const W_EXTERNAL = 0.5;
export const W_INTERNAL = 0.5;

export function getSupplyGaps({ zone_id, severity, is_cut_off }) {
  return repo.listSupplyGaps({ zone_id, severity, is_cut_off });
}

// bottlenecks rows carry segment_ids as BigInt[] (text-cast in SQL already
// via ::text, so no BigInt-to-string reshape needed here) — kept as a thin
// pass-through in case ranking/shaping logic grows later.
export async function getBottlenecks({ limit }) {
  return repo.bottlenecks({ limit });
}

// ── helpers ─────────────────────────────────────────────────────────
// Prisma Decimal + "+" string-concatenates — always Number() first.
const num = (v) => (v === null || v === undefined ? null : Number(v));
const round4 = (v) => (v === null ? null : Math.round(v * 10000) / 10000);

// A district that can't be reached from Guwahati is "isolated" no matter
// how healthy its internal roads are — good roads inside an island don't
// get supplies delivered.
export function accessibilityBand(index, connectivity) {
  if (index === null) return null;
  if (connectivity !== null && connectivity < CUT_OFF_THRESHOLD) return "isolated";
  if (index >= 0.8) return "good";
  if (index >= 0.5) return "degraded";
  if (index >= CUT_OFF_THRESHOLD) return "poor";
  return "isolated";
}

function isStale(computedAt) {
  if (!computedAt) return true;
  return Date.now() - new Date(computedAt).getTime() > STALE_AFTER_MINUTES * 60_000;
}

// Build the Prisma filter for districts.connectivity from the query.
function connectivityFilter({ max_connectivity, is_cut_off }) {
  const f = {};
  if (max_connectivity !== undefined) f.lte = max_connectivity;
  if (is_cut_off === true) f.lt = Math.min(CUT_OFF_THRESHOLD, f.lt ?? Infinity);
  if (is_cut_off === false) f.gte = CUT_OFF_THRESHOLD;
  return Object.keys(f).length ? f : undefined;
}

// NULL scores sort last (never computed = unknown, not "worst").
const ascNullsLast = (a, b) => {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
};

function shapeDistrict(d) {
  const connectivity = round4(num(d.connectivity));
  const internal = round4(num(d.internal_connectivity));
  return {
    district_id: d.district_id,
    name: d.name,
    state_name: d.state_name,
    hq: d.hq_lon !== null && d.hq_lat !== null ? { lon: d.hq_lon, lat: d.hq_lat } : null,
    baseline_duration_s: d.baseline_duration_s,
    connectivity,
    internal_connectivity: internal,
    // null = never computed, so we can't say either way
    is_cut_off: connectivity === null ? null : connectivity < CUT_OFF_THRESHOLD,
    computed_at: d.computed_at,
    stale: isStale(d.computed_at),
  };
}

function baseMeta(rows) {
  return {
    count: rows.length,
    cut_off_threshold: CUT_OFF_THRESHOLD,
    stale_after_minutes: STALE_AFTER_MINUTES,
    stale_count: rows.filter((r) => r.stale).length,
    generated_at: new Date().toISOString(),
  };
}

// ── /connectivity ───────────────────────────────────────────────────
export async function getConnectivity(query) {
  const { zone_id, state_name, max_connectivity, is_cut_off, limit } = query;

  const districts = await repo.listDistricts({
    zone_id,
    state_name,
    connectivity: connectivityFilter({ max_connectivity, is_cut_off }),
  });

  const rows = districts
    .map(shapeDistrict)
    .sort((a, b) => ascNullsLast(a.connectivity, b.connectivity))
    .slice(0, limit);

  return {
    rows,
    meta: {
      ...baseMeta(rows),
      cut_off_count: rows.filter((r) => r.is_cut_off === true).length,
      formula: "connectivity = T_base / T_current (OSRM Guwahati -> district HQ), clamped to [0,1]; 0 = unreachable",
    },
  };
}

// ── /accessibility ──────────────────────────────────────────────────
export async function getAccessibility(query) {
  const { zone_id, state_name, max_connectivity, is_cut_off, band, limit } = query;

  const districts = await repo.listDistricts({
    zone_id,
    state_name,
    connectivity: connectivityFilter({ max_connectivity, is_cut_off }),
  });

  const gaps = await repo.listSupplyGapsForZones(districts.map((d) => d.district_id));
  const gapsByZone = new Map();
  for (const g of gaps) {
    if (!gapsByZone.has(g.zone_id)) gapsByZone.set(g.zone_id, []);
    gapsByZone.get(g.zone_id).push({
      commodity_type: g.commodity_type,
      severity: g.severity,
      is_cut_off: g.is_cut_off,
      stock_days_remaining: num(g.stock_days_remaining),
    });
  }

  let rows = districts.map((d) => {
    const base = shapeDistrict(d);
    // Both inputs are needed; a half-computed district has no honest index.
    const index =
      base.connectivity === null || base.internal_connectivity === null
        ? null
        : round4(W_EXTERNAL * base.connectivity + W_INTERNAL * base.internal_connectivity);
    const districtGaps = gapsByZone.get(d.district_id) ?? [];
    return {
      ...base,
      accessibility_index: index,
      band: accessibilityBand(index, base.connectivity),
      supply_gaps: districtGaps,
      supply_gap_count: districtGaps.length,
    };
  });

  if (band) rows = rows.filter((r) => r.band === band);

  rows = rows
    .sort((a, b) => ascNullsLast(a.accessibility_index, b.accessibility_index))
    .slice(0, limit);

  return {
    rows,
    meta: {
      ...baseMeta(rows),
      weights: { connectivity: W_EXTERNAL, internal_connectivity: W_INTERNAL },
      formula: `accessibility_index = ${W_EXTERNAL} * connectivity + ${W_INTERNAL} * internal_connectivity`,
      bands: { good: ">= 0.8", degraded: ">= 0.5", poor: `>= ${CUT_OFF_THRESHOLD}`, isolated: `< ${CUT_OFF_THRESHOLD}, or external connectivity < ${CUT_OFF_THRESHOLD}` },
    },
  };
}
