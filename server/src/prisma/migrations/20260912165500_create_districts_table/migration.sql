-- ============================================================
-- Migration: 20260912165500_create_districts_table
--
-- Creates the `districts` table as a denormalized projection of
-- administrative_zones WHERE level = 'district', covering all
-- 125 NER districts across all 7 North Eastern Region states
-- (Assam 35, Arunachal Pradesh 25, Manipur 16, Meghalaya 12,
--  Nagaland 12, Mizoram 11, Tripura 8, Sikkim 6).
--
-- Stores:
--   - district metadata (district_id = zone_id, name, state_name, parent_id, area_sqkm)
--   - HQ coordinates (hq_lon, hq_lat) resolved spatially with centroid fallback
--   - T_base (disruption-free OSRM baseline duration in seconds from Guwahati hub)
--     stored in both `baseline_duration_s` and `t_base`
--   - Task 1 score: connectivity = T_base / T_current (in [0.0, 1.0])
--   - Task 2 score: internal_connectivity = (Signal A + Signal B + Signal C) / 3 (in [0.0, 1.0])
--   - computed_at timestamp of last 30-minute APScheduler job update
-- ============================================================

-- ── 1. Create the districts table ────────────────────────────

CREATE TABLE "districts" (
    -- Primary key directly mirrors administrative_zones.zone_id
    "district_id"           INTEGER          NOT NULL,

    -- Basic attributes copied from administrative_zones
    "name"                  TEXT             NOT NULL,
    "state_name"            TEXT,            -- Parent state name for fast dashboard filtering
    "parent_id"             INTEGER,         -- FK -> administrative_zones.zone_id (state level)
    "area_sqkm"             DECIMAL(12, 3),

    -- District HQ coordinates (lon, lat)
    -- Cached directly so routing & matrix jobs do not require joins on every cycle
    "hq_lon"                DOUBLE PRECISION,
    "hq_lat"                DOUBLE PRECISION,

    -- Task 1: Baseline travel time from Guwahati hub (seconds)
    -- Computed disruption-free via OSRM and cached
    "baseline_duration_s"   INTEGER,
    "t_base"                INTEGER,

    -- Task 1: External connectivity score [0.0, 1.0]
    -- Formula: T_base / T_current from Guwahati
    -- 1.00 = reachable at baseline speed, 0.00 = completely cut off
    "connectivity"          DECIMAL(5, 4),

    -- Task 2: Internal road network health score [0.0, 1.0]
    -- Formula: (Signal A [blockage] + Signal B [throughput] + Signal C [severity]) / 3
    "internal_connectivity" DECIMAL(5, 4),

    -- Timestamp when connectivity metrics were last computed
    "computed_at"           TIMESTAMPTZ,

    CONSTRAINT "districts_pkey" PRIMARY KEY ("district_id")
);

-- ── 2. Seed initial 125 districts from administrative_zones ──
--
-- Pulls all districts (level = 'district').
-- HQ coordinates are extracted:
--   1) From administrative_hq settlement if spatially contained in district geom
--   2) Or fallback to district polygon centroid / interior point (ST_PointOnSurface)
-- Scores & t_base start as NULL and will be populated by the calculation job.

INSERT INTO "districts" (
    district_id,
    name,
    state_name,
    parent_id,
    area_sqkm,
    hq_lon,
    hq_lat,
    baseline_duration_s,
    t_base,
    connectivity,
    internal_connectivity,
    computed_at
)
SELECT
    az.zone_id                          AS district_id,
    az.name                             AS name,
    parent_state.name                   AS state_name,
    az.parent_id                        AS parent_id,
    az.area_sqkm                        AS area_sqkm,
    COALESCE(
        ST_X(hq_s.geom::geometry),
        ST_X(ST_PointOnSurface(az.geom)),
        ST_X(ST_Centroid(az.geom))
    )                                   AS hq_lon,
    COALESCE(
        ST_Y(hq_s.geom::geometry),
        ST_Y(ST_PointOnSurface(az.geom)),
        ST_Y(ST_Centroid(az.geom))
    )                                   AS hq_lat,
    NULL::INTEGER                       AS baseline_duration_s,
    NULL::INTEGER                       AS t_base,
    NULL::DECIMAL(5, 4)                 AS connectivity,
    NULL::DECIMAL(5, 4)                 AS internal_connectivity,
    NULL::TIMESTAMPTZ                   AS computed_at
FROM administrative_zones az
LEFT JOIN administrative_zones parent_state
       ON parent_state.zone_id = az.parent_id
      AND parent_state.level   = 'state'
LEFT JOIN LATERAL (
    SELECT s.geom
    FROM settlements s
    WHERE s.kind = 'administrative_hq'
      AND az.geom IS NOT NULL
      AND ST_Contains(az.geom, s.geom)
    LIMIT 1
) hq_s ON TRUE
WHERE az.level = 'district'
ON CONFLICT (district_id) DO NOTHING;

-- ── 3. Performance Indexes ───────────────────────────────────

-- Fast state-level grouping for dashboards
CREATE INDEX "districts_parent_id_idx"
    ON "districts" ("parent_id");

-- Range queries on Task 1 connectivity (e.g. find cut-off districts < 0.5)
CREATE INDEX "districts_connectivity_idx"
    ON "districts" ("connectivity");

-- Range queries on Task 2 internal connectivity
CREATE INDEX "districts_internal_connectivity_idx"
    ON "districts" ("internal_connectivity");

-- ── 4. Table Comments ────────────────────────────────────────

COMMENT ON TABLE "districts" IS
    'Denormalized district-level view of administrative_zones (level=district). '
    'Covers all 125 NER districts across 7 states. '
    'Updated every 30 minutes by analysis_engine/dist_connectivity.py. '
    'Stores t_base, connectivity (Guwahati access), and internal_connectivity.';

COMMENT ON COLUMN "districts"."t_base" IS
    'Baseline travel time (seconds) from Guwahati hub to district HQ under clear conditions.';

COMMENT ON COLUMN "districts"."connectivity" IS
    'Task 1 external connectivity score [0.0, 1.0]. Formula: min(1, T_base / T_current).';

COMMENT ON COLUMN "districts"."internal_connectivity" IS
    'Task 2 internal road network score [0.0, 1.0]. Formula: (A + B + C) / 3.';
