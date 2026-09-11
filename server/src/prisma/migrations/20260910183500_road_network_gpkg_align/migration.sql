-- ==============================================================================
-- Migration: 20260910183500_road_network_gpkg_align
-- 1. Upgrade node_id, source_node, target_node, and nearest_node_id to BIGINT
--    to natively store 64-bit OpenStreetMap Node IDs without integer overflow.
-- 2. Add road metadata and OSM way lineage columns to road_segments.
-- 3. Add spatial GIST indexes on road_segments and road_nodes for fast queries.
-- ==============================================================================

-- ── 1. Drop existing FK constraints referencing road_nodes(node_id) ─────────
ALTER TABLE "road_segments"
  DROP CONSTRAINT IF EXISTS "road_segments_source_node_fkey",
  DROP CONSTRAINT IF EXISTS "road_segments_target_node_fkey";

ALTER TABLE "pois"
  DROP CONSTRAINT IF EXISTS "pois_nearest_node_id_fkey";

ALTER TABLE "settlements"
  DROP CONSTRAINT IF EXISTS "settlements_nearest_node_id_fkey";

-- ── 2. Alter column types to BIGINT across all referencing tables ────────────
ALTER TABLE "road_nodes"
  ALTER COLUMN "node_id" TYPE BIGINT;

ALTER TABLE "road_segments"
  ALTER COLUMN "source_node" TYPE BIGINT,
  ALTER COLUMN "target_node" TYPE BIGINT;

ALTER TABLE "pois"
  ALTER COLUMN "nearest_node_id" TYPE BIGINT;

-- ── 3. Add road attributes and OSM lineage to road_segments ──────────────────
ALTER TABLE "road_segments"
  ADD COLUMN IF NOT EXISTS "name" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "highway" VARCHAR(50),
  ADD COLUMN IF NOT EXISTS "oneway" VARCHAR(10) DEFAULT 'no',
  ADD COLUMN IF NOT EXISTS "surface" VARCHAR(50),
  ADD COLUMN IF NOT EXISTS "osm_way_id" BIGINT;

-- ── 4. Re-create Foreign Key constraints with matching BIGINT types ──────────
ALTER TABLE "road_segments"
  ADD CONSTRAINT "road_segments_source_node_fkey"
    FOREIGN KEY ("source_node") REFERENCES "road_nodes"("node_id")
    ON UPDATE CASCADE ON DELETE SET NULL,
  ADD CONSTRAINT "road_segments_target_node_fkey"
    FOREIGN KEY ("target_node") REFERENCES "road_nodes"("node_id")
    ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE "pois"
  ADD CONSTRAINT "pois_nearest_node_id_fkey"
    FOREIGN KEY ("nearest_node_id") REFERENCES "road_nodes"("node_id")
    ON UPDATE CASCADE ON DELETE SET NULL;

-- ── 5. Spatial & Lineage Indexes ─────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS "road_segments_osm_way_id_idx"
  ON "road_segments" ("osm_way_id");

CREATE INDEX IF NOT EXISTS "idx_road_segments_geom"
  ON "road_segments" USING GIST ("geom");

CREATE INDEX IF NOT EXISTS "idx_road_nodes_geom"
  ON "road_nodes" USING GIST ("geom");
