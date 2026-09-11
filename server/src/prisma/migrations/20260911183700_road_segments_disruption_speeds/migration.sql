-- Migration: 20260911183700_road_segments_disruption_speeds
-- ──────────────────────────────────────────────────────────
-- Adds base_speed and current_speed to road_segments.
--
-- base_speed:    nominal km/h from ner_truck_profile.lua (highway type +
--                maxspeed tag + unpaved surface penalty). Set once on import
--                via export_base_speeds.py / build_segments_gpkg.py. Never
--                updated after that.
--
-- current_speed: km/h currently fed to osrm-customize --segment-speed-file.
--                Equals base_speed when the road is clear.
--                Disruption events lower it (min 1.0 — OSRM rejects 0).
--                sync_disruptions.py queries WHERE current_speed < base_speed
--                every 30 min to build the full active-disruptions CSV.
--
-- No last_updated column needed: sync_disruptions.py sends ALL disrupted
-- segments (WHERE current_speed < base_speed) on every run, not just those
-- updated in the last 30 minutes.  osrm-customize rebuilds the full MLD
-- graph from scratch, so omitting a disrupted segment would silently
-- restore it.

-- ── 1. Add columns ────────────────────────────────────────────────────────
ALTER TABLE road_segments
  ADD COLUMN IF NOT EXISTS base_speed    NUMERIC(5, 2) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS current_speed NUMERIC(5, 2) DEFAULT NULL;

-- ── 2. Back-fill from practical_speed_kmh where available ─────────────────
--   practical_speed_kmh is the closest existing approximation.
--   Run export_base_speeds.py + the UPDATE in step 5 to get exact Lua values.
UPDATE road_segments
SET base_speed    = practical_speed_kmh,
    current_speed = practical_speed_kmh
WHERE practical_speed_kmh IS NOT NULL
  AND base_speed IS NULL;

-- For rows where practical_speed_kmh is also NULL, fall back to the
-- HIGHWAY_SPEED lookup from ner_truck_profile.lua:
UPDATE road_segments
SET base_speed = CASE highway
    WHEN 'motorway'        THEN 80
    WHEN 'motorway_link'   THEN 60
    WHEN 'trunk'           THEN 70
    WHEN 'trunk_link'      THEN 50
    WHEN 'primary'         THEN 60
    WHEN 'primary_link'    THEN 45
    WHEN 'secondary'       THEN 50
    WHEN 'secondary_link'  THEN 40
    WHEN 'tertiary'        THEN 40
    WHEN 'tertiary_link'   THEN 30
    WHEN 'unclassified'    THEN 25
    WHEN 'residential'     THEN 20
    WHEN 'service'         THEN 15
    WHEN 'track'           THEN 15
    WHEN 'road'            THEN 20
    ELSE                        20
  END
WHERE base_speed IS NULL;

UPDATE road_segments
SET current_speed = base_speed
WHERE current_speed IS NULL;

-- ── 3. CHECK constraints — OSRM rejects speed = 0 ─────────────────────────
ALTER TABLE road_segments
  ADD CONSTRAINT chk_current_speed_positive
  CHECK (current_speed IS NULL OR current_speed > 0);

ALTER TABLE road_segments
  ADD CONSTRAINT chk_base_speed_positive
  CHECK (base_speed IS NULL OR base_speed > 0);

-- ── 4. Partial index for the 30-min sync query ────────────────────────────
--   sync_disruptions.py: SELECT source_node, target_node, current_speed
--                        FROM road_segments WHERE current_speed < base_speed
--   This index is tiny (only disrupted rows) and makes the query instant.
CREATE INDEX IF NOT EXISTS idx_road_segments_disrupted
  ON road_segments (source_node, target_node, current_speed)
  WHERE current_speed < base_speed;

-- ── 5. After migration: load exact base speeds from export_base_speeds.py ──
-- Run outside this migration (needs the CSV to exist first):
--
--   python router/pipeline/export_base_speeds.py
--
--   CREATE TEMP TABLE base_speeds_staging (
--     from_node_id BIGINT, to_node_id BIGINT, base_speed NUMERIC(5,2)
--   );
--   \COPY base_speeds_staging FROM 'data/derived/base_speeds.csv' CSV HEADER;
--
--   UPDATE road_segments rs
--   SET    base_speed    = b.base_speed,
--          current_speed = b.base_speed  -- reset to clean baseline
--   FROM   base_speeds_staging b
--   WHERE  rs.source_node = b.from_node_id
--     AND  rs.target_node = b.to_node_id;
