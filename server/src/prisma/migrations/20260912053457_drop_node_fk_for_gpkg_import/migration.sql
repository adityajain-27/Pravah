-- Migration: 20260912053457_drop_node_fk_for_gpkg_import
-- ────────────────────────────────────────────────────────
-- Drops the FK constraints from road_segments → road_nodes so that the
-- GeoPackage bulk import (ogr2ogr) can populate road_segments directly
-- from OSM node IDs without needing road_nodes pre-populated.
--
-- Background:
--   road_nodes is empty. road_segments.source_node / target_node store the
--   raw 64-bit OSM node IDs (same values used by OSRM --segment-speed-file).
--   The FK was originally designed for a different population order and
--   caused ogr2ogr -skipfailures to silently drop every insert.
--
--   road_nodes will be populated separately (or left empty — OSRM only needs
--   the node IDs on road_segments and segment_osm_nodes, not the road_nodes
--   table itself for routing purposes).
--
-- After this migration you can run:
--   .\ogr2ogr.exe -f "PostgreSQL" ...  (see router/pipeline/import_segments.ps1)
-- ────────────────────────────────────────────────────────────────────────────

-- ── 1. Drop FK constraints that reference the empty road_nodes table ─────────
ALTER TABLE road_segments
  DROP CONSTRAINT IF EXISTS road_segments_source_node_fkey,
  DROP CONSTRAINT IF EXISTS road_segments_target_node_fkey;

-- ── 2. Also drop the FK from pois → road_nodes if road_nodes stays empty ─────
--   (pois.nearest_node_id will just remain NULL until road_nodes is populated)
ALTER TABLE pois
  DROP CONSTRAINT IF EXISTS pois_nearest_node_id_fkey;

-- ── 3. Drop FK from settlements → road_nodes for the same reason ─────────────
ALTER TABLE settlements
  DROP CONSTRAINT IF EXISTS settlements_nearest_node_id_fkey;
