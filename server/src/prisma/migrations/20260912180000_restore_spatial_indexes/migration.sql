-- Restores the spatial indexes every hot query in the app depends on.
--
-- Why this is needed even though earlier migrations already CREATE INDEX'd
-- some of these: the GPKG road-network import dropped and recreated its
-- tables, which takes their indexes with them. A live check of pg_indexes
-- found only 2 GIST indexes present (road_segments.geom, field_reports.geom)
-- across 18 geometry columns, while `prisma migrate status` still reports
-- clean — exactly the "don't trust migrate status here" caveat in
-- prisma/RAW_SQL_NOTES.md. IF NOT EXISTS throughout, so this is a safe no-op
-- for the ones that did survive.
--
-- Measured impact: with no index on the pgRouting path, a single
-- dijkstraWithLiveCost() call over 599k segments took 83s.

-- ── Geofencing: the district-scoping backbone ───────────────────────────────
-- shared/utils/geofence.js#findZoneContainingPoint (ST_Contains) and
-- #findZonesIntersectingPolygon (ST_Intersects) run on EVERY alert ingest,
-- both SACHET and ML. Without this it's a sequential scan over every
-- district polygon per alert.
CREATE INDEX IF NOT EXISTS idx_administrative_zones_geom
  ON administrative_zones USING GIST (geom);

-- ── Alert fan-out ──────────────────────────────────────────────────────────
-- geofence.js#findDriversNearPoint ST_DWithin's against trips' current route
-- geometry to decide which drivers to notify; alerts.geom is hit by
-- findRecentDuplicate()'s proximity dedupe on every ML ingest.
CREATE INDEX IF NOT EXISTS idx_alerts_geom ON alerts USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_trips_current_route_geom
  ON trips USING GIST (current_route_geom);
CREATE INDEX IF NOT EXISTS idx_trips_planned_route_geom
  ON trips USING GIST (planned_route_geom);

-- ── Confidence / impact engine ─────────────────────────────────────────────
-- incidents.repository.js#findNearbyActive (ST_DWithin, the dedupe check on
-- every field report) and #segmentsWithinBuffer (ST_Intersects, the impact
-- calculator behind applyLadder).
CREATE INDEX IF NOT EXISTS idx_disruptions_geom ON disruptions USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_road_segments_geom
  ON road_segments USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_field_reports_geom
  ON field_reports USING GIST (geom);

-- ── District scoping on the CRUD modules ───────────────────────────────────
-- shipment.repository.js and deliveries.repository.js both ST_Within these
-- against a district polygon for every list request an officer makes.
CREATE INDEX IF NOT EXISTS idx_shipments_origin_geom
  ON shipments USING GIST (origin_geom);
CREATE INDEX IF NOT EXISTS idx_shipments_dest_geom
  ON shipments USING GIST (dest_geom);

-- ── Routing ────────────────────────────────────────────────────────────────
-- road_nodes is currently empty (the GPKG import puts OSM node IDs directly
-- on road_segments — see 20260912053457_drop_node_fk_for_gpkg_import), but
-- index it anyway so it isn't a cliff if that table ever gets populated.
-- source_node/target_node are the pgr_dijkstra graph columns; the B-tree
-- indexes on them come from schema.prisma's @@index and are separate.
CREATE INDEX IF NOT EXISTS idx_road_nodes_geom ON road_nodes USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_route_geometries_geom
  ON route_geometries USING GIST (geom);

-- ── Situational awareness ──────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_settlements_geom ON settlements USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_transport_facilities_geom
  ON transport_facilities USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_pois_geom ON pois USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_weather_observations_geom
  ON weather_observations USING GIST (geom);

-- ── Impact -> affected trips ───────────────────────────────────────────────
-- incidents.repository.js#findAffectedTrips uses the array-overlap operator
-- && on planned_segment_ids, which needs GIN to be anything but a full scan.
-- Flagged as missing in PLAN_RECONCILIATION.md §7.
CREATE INDEX IF NOT EXISTS idx_trips_planned_segment_ids
  ON trips USING GIN (planned_segment_ids);

-- ── GPS ping lookups ───────────────────────────────────────────────────────
-- Not a spatial index: the live-position reads are always "latest ping for
-- this trip", which is a B-tree range scan, not a geometry search.
CREATE INDEX IF NOT EXISTS idx_gps_pings_trip_ts
  ON gps_pings (trip_id, ts DESC);
