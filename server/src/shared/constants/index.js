// Tuning knobs used across modules — named here so they're not buried as
// magic numbers (docs/SERVER_PLAN.md §5.3: this is the stuff you end up
// hunting for across four files at 11pm during demo rehearsal).

// Evidence authority by source type — docs/SERVER_PLAN.md §5.3's
// SOURCE_AUTHORITY, rekeyed: the plan's version used source names
// (ndma_cap, pwd_officer, satellite, citizen...) that don't match the real
// EvidenceSourceType enum in schema.prisma (field_report, weather,
// fleet_telemetry, ml_prediction, news) — PLAN_RECONCILIATION.md §3 flags
// this as the bug where every lookup fell through to `?? 0.5`.
//
// field_report has no entry here on purpose: a field report's authority
// comes from the reporter's role + track record (ROLE_PRIOR + their
// reliability_alpha/beta), computed per-report in incidents.confidence.js,
// not a flat number — a district_officer's report and a first-time
// citizen's report are both `source_type = field_report` but shouldn't
// count the same.
export const SOURCE_AUTHORITY = {
  government_alert: 0.90, // NDMA/SACHET CAP — the most authoritative source we ingest.
                          // Must match the weight alerts.service.js persists on the
                          // evidence row; without an entry here authorityFor() fell
                          // through to `?? 0.5`, scoring an official disaster warning
                          // BELOW a rain gauge.
  weather: 0.85,         // official IMD/CWC-grade data
  fleet_telemetry: 0.60, // a vehicle's own device — real but not human-verified
  ml_prediction: 0.50,   // a model's output — useful signal, never authoritative (segment_state.status is never set from this)
  news: 0.35,            // unverified media
};

// Role → default reliability prior for a brand-new user — Plan.md §6.2
export const ROLE_PRIOR = {
  admin: 0.9, state_officer: 0.9, district_officer: 0.85, pwd_engineer: 0.85,
  logistician: 0.7, driver: 0.6, citizen: 0.35,
};

// Recency decay half-life τ, in hours, by disruption type — Plan.md §6.2
export const DECAY_TAU_HOURS = {
  congestion: 2, flood: 24, road_damage: 72, landslide: 72, bridge_damage: 168,
};

// Confidence → action ladder — Plan.md §6.3
export const LADDER = [
  { min: 0.80, status: "impassable" },
  { min: 0.55, status: "heavy_avoid" },
  { min: 0.30, status: "soft_avoid" },
  { min: 0.00, status: "open" },
];

export const CORROBORATION_K = 0.4; // 1 + k·ln(1+n)

// Impact calculator — Plan.md §8.4.4
export const IMPACT_BUFFER_M = 200;

// Dedupe window for ingestReport()'s "is there already an active
// disruption of this type nearby" check — Plan.md §8.4.1
export const DEDUPE_RADIUS_M = 500;
export const DEDUPE_WINDOW_HOURS = 6;

// Geo-snapping — Plan.md §6.4
export const SNAP_MIN_RADIUS_M = 50;
export const SNAP_ACCURACY_MULTIPLIER = 3;
export const SNAP_AMBIGUITY_MARGIN_M = 15;

// Field-report auto-approval — a report's ML-computed score (delivered
// async via POST /internal/field-reports/:id/score, since scoring isn't
// instant) at or above this is trusted directly for routing with no
// officer in the loop; below it, the report stays "pending" until an
// officer confirms/rejects via PATCH /:id/status. No score column exists
// in schema.prisma yet — score arrives only through the ingest payload
// until a teammate adds persistent storage for it.
export const FIELD_REPORT_AUTO_CONFIRM_SCORE = 0.3;

// Routing cost multiplier for predicted risk — Plan.md §7.2. The
// (not-yet-built) routing module's pgRouting cost function is
// `... * (1 + ML_RISK_WEIGHT * predicted_risk_24h)`, so a segment ML
// flags as high-risk costs more to route through without ever being
// marked impassable — predictions writes predicted_risk_24h, never
// status (docs/SERVER_PLAN.md §8.4.3 / §8.9's hard rule).
export const ML_RISK_WEIGHT = 2.0;
