-- ============================================================
-- Migration: gis_schema_align
-- Aligns settlements and administrative_zones with the GIS
-- source layer field definitions.
-- Drops columns that have no counterpart in the GIS files,
-- drops the FK constraints that back those columns,
-- drops the related indexes, and creates transport_facilities.
-- ============================================================

-- ── 1. settlements ──────────────────────────────────────────

-- Drop FK constraints on columns being removed
ALTER TABLE "settlements"
  DROP CONSTRAINT IF EXISTS "settlements_zone_id_fkey";

ALTER TABLE "settlements"
  DROP CONSTRAINT IF EXISTS "settlements_nearest_node_id_fkey";

-- Drop the index that referenced zone_id
DROP INDEX IF EXISTS "settlements_zone_id_idx";

-- Drop columns not present in the GIS source
ALTER TABLE "settlements"
  DROP COLUMN IF EXISTS "name_local",
  DROP COLUMN IF EXISTS "zone_id",
  DROP COLUMN IF EXISTS "nearest_node_id";

-- ── 2. administrative_zones ──────────────────────────────────

-- Drop FK constraint on hq_place_id (references settlements)
ALTER TABLE "administrative_zones"
  DROP CONSTRAINT IF EXISTS "administrative_zones_hq_place_id_fkey";

-- Drop columns not present in the GIS source
ALTER TABLE "administrative_zones"
  DROP COLUMN IF EXISTS "name_local",
  DROP COLUMN IF EXISTS "lgd_code",
  DROP COLUMN IF EXISTS "hq_place_id",
  DROP COLUMN IF EXISTS "population";

-- ── 3. transport_facilities (new table) ──────────────────────

CREATE TABLE "transport_facilities" (
    "transport_id"   BIGINT        NOT NULL,
    "name"           VARCHAR(100),
    "source_ref"     VARCHAR(12),
    "transport_type" VARCHAR(30),
    "source"         VARCHAR(20),
    "geom"           geometry(Point, 4326),

    CONSTRAINT "transport_facilities_pkey" PRIMARY KEY ("transport_id")
);

-- Spatial index for proximity / zone-join queries
CREATE INDEX "transport_facilities_geom_idx"
  ON "transport_facilities" USING GIST ("geom");
