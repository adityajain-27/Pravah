-- ==============================================================================
-- Migration: 20261007134500_split_road_segments_and_segment_features
-- 1. Updates road_segments:
--    - Adds base_rate and current_rate for 4-column OSRM customization
--    - Drops deprecated/relocated columns: gsi_susceptibility, avg_slope, practical_speed_kmh
-- 2. Creates segment_features (non-GIS 1:1 feature table keyed by segment_id)
--    containing all terrain, hydrology, landslide, flood, and rerouting features.
-- ==============================================================================

-- ── 1. Alter road_segments ────────────────────────────────────────────────────
ALTER TABLE "road_segments"
  ADD COLUMN IF NOT EXISTS "base_rate"    NUMERIC(8, 4) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS "current_rate" NUMERIC(8, 4) DEFAULT NULL;

ALTER TABLE "road_segments"
  DROP COLUMN IF EXISTS "gsi_susceptibility",
  DROP COLUMN IF EXISTS "avg_slope",
  DROP COLUMN IF EXISTS "practical_speed_kmh";

ALTER TABLE "road_segments"
  DROP CONSTRAINT IF EXISTS "chk_base_rate_positive",
  DROP CONSTRAINT IF EXISTS "chk_current_rate_positive";

ALTER TABLE "road_segments"
  ADD CONSTRAINT "chk_base_rate_positive"
    CHECK ("base_rate" IS NULL OR "base_rate" > 0),
  ADD CONSTRAINT "chk_current_rate_positive"
    CHECK ("current_rate" IS NULL OR "current_rate" > 0);

DROP INDEX IF EXISTS "idx_road_segments_disrupted";
CREATE INDEX IF NOT EXISTS "idx_road_segments_disrupted"
  ON "road_segments" ("source_node", "target_node", "current_speed", "current_rate")
  WHERE "current_speed" < "base_speed" OR "current_rate" < "base_rate";

-- ── 2. Create segment_features (Non-GIS table) ────────────────────────────────
CREATE TABLE IF NOT EXISTS "segment_features" (
  "segment_id"                      BIGINT  NOT NULL,
  "osm_way_id"                      BIGINT,
  "mid_lon"                         REAL,
  "mid_lat"                         REAL,
  "is_bridge"                       BOOLEAN NOT NULL DEFAULT false,
  "is_tunnel"                       BOOLEAN NOT NULL DEFAULT false,
  "elevation_m"                     REAL,
  "avg_slope"                       REAL,
  "curvature_deg_per_km"            REAL,
  "tpi_500m_min"                    REAL,
  "tpi_2km_min"                     REAL,
  "twi_proxy"                       REAL,
  "dist_to_water_m"                 REAL,
  "hand_proxy_m"                    REAL,
  "glofas_rp10_depth_m"             REAL,
  "glofas_rp50_depth_m"             REAL,
  "glofas_rp100_depth_m"            REAL,
  "is_flood_candidate"              BOOLEAN NOT NULL DEFAULT false,
  "flood_susceptibility"            REAL,
  "flood_risk"                      REAL,
  "max_slope_buffer_deg"            REAL,
  "p90_slope_buffer_deg"            REAL,
  "cross_slope_deg"                 REAL,
  "min_plan_curvature"              REAL,
  "monsoon_aspect_score"            REAL,
  "gsi_susceptibility"              REAL,
  "landslide_susceptibility"        REAL,
  "dist_to_high_ls_m"               REAL,
  "high_risk_chunk_count"           INTEGER,
  "is_landslide_candidate"          BOOLEAN NOT NULL DEFAULT false,
  "landslide_risk"                  REAL,
  "disaster_proneness"              REAL,
  "shared_node_segments_count"      INTEGER,
  "dist_to_uturn_m"                 REAL,
  "ease_of_rerouting"               REAL,
  "disruption_driven_penalty_score" REAL    NOT NULL DEFAULT 0.0,

  CONSTRAINT "segment_features_pkey" PRIMARY KEY ("segment_id"),
  CONSTRAINT "segment_features_segment_id_fkey"
    FOREIGN KEY ("segment_id") REFERENCES "road_segments"("segment_id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "segment_features_osm_way_id_idx"
  ON "segment_features" ("osm_way_id");

CREATE INDEX IF NOT EXISTS "segment_features_is_flood_candidate_idx"
  ON "segment_features" ("is_flood_candidate")
  WHERE "is_flood_candidate" = true;

CREATE INDEX IF NOT EXISTS "segment_features_is_landslide_candidate_idx"
  ON "segment_features" ("is_landslide_candidate")
  WHERE "is_landslide_candidate" = true;
