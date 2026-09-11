# Raw SQL notes — things `schema.prisma` can't express

Run these ONCE, right after your first `npx prisma migrate dev --name init`,
by creating a follow-up migration:

```
npx prisma migrate dev --create-only --name postgis_indexes_and_partitions
```

That creates an empty `migration.sql` file under
`prisma/migrations/<timestamp>_postgis_indexes_and_partitions/`. Paste the
SQL below into it, then run `npx prisma migrate dev` again to apply it.

---

## 1. Enable PostGIS (if not already enabled by the extension setting)

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
```

## 2. Spatial + trigram indexes

Prisma's schema language can create plain B-tree indexes but not GIST or
trigram indexes, so add these by hand:

```sql
CREATE INDEX idx_admin_zones_geom ON administrative_zones USING GIST (geom);
CREATE INDEX idx_settlements_geom ON settlements USING GIST (geom);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX idx_settlements_name_trgm ON settlements USING GIN (name gin_trgm_ops);
CREATE INDEX idx_pois_geom ON pois USING GIST (geom);
CREATE INDEX idx_road_segments_geom ON road_segments USING GIST (geom);
CREATE INDEX idx_road_nodes_geom ON road_nodes USING GIST (geom);
CREATE INDEX idx_disruptions_geom ON disruptions USING GIST (geom);
CREATE INDEX idx_field_reports_geom ON field_reports USING GIST (geom);
CREATE INDEX idx_route_geometries_geom ON route_geometries USING GIST (geom);
CREATE INDEX idx_gps_pings_geom ON gps_pings USING GIST (geom);
```

## 3. Converting the 3 range-partitioned tables

`gps_pings`, `weather_observations`, and `risk_scores` are marked
`[PARTITION BY RANGE(ts)]` on the diagram. They're modeled as normal
tables in `schema.prisma` (Prisma can't declare partitioning), so convert
each to a partitioned table manually. Pattern for `gps_pings` — repeat
for the other two, adjusting partition boundaries and interval
(gps_pings: daily, weather_observations: monthly, risk_scores: daily):

```sql
-- 1. Rename the table Prisma created
ALTER TABLE gps_pings RENAME TO gps_pings_old;

-- 2. Recreate it as a partitioned table with the same columns.
--    (copy the column list from the migration.sql Prisma generated
--    for the original CREATE TABLE, then add PARTITION BY RANGE (ts))
CREATE TABLE gps_pings (
  id          BIGSERIAL,
  trip_id     INTEGER REFERENCES trips(trip_id),
  vehicle_id  INTEGER REFERENCES vehicles(vehicle_id),
  ts          TIMESTAMPTZ NOT NULL,
  geom        geometry(Point, 4326),
  speed_kmh   NUMERIC(5,2),
  event_type  "GpsEventType" NOT NULL DEFAULT 'moving',
  -- the partition key MUST be part of every unique constraint
  UNIQUE (trip_id, ts),
  PRIMARY KEY (id, ts)
) PARTITION BY RANGE (ts);

-- 3. Create at least one partition so inserts don't fail immediately
CREATE TABLE gps_pings_default PARTITION OF gps_pings DEFAULT;

-- 4. Copy old data across (skip if this is a fresh DB)
INSERT INTO gps_pings SELECT * FROM gps_pings_old;
DROP TABLE gps_pings_old;
```

For production, use `pg_partman` (mentioned on the diagram) to
auto-create daily/monthly partitions and drop old ones on a schedule,
instead of relying only on the DEFAULT partition:

```sql
CREATE EXTENSION IF NOT EXISTS pg_partman;
SELECT partman.create_parent(
  p_parent_table => 'public.gps_pings',
  p_control      => 'ts',
  p_type         => 'range',
  p_interval     => 'daily'
);
```

**Important:** after doing this, `prisma migrate dev` will keep working
for every OTHER table, but Prisma will think `gps_pings` /
`weather_observations` / `risk_scores` still look like the plain table
it created — it has no concept of partitioning. Prisma Migrate diffing
against these three tables can get confused (it may try to "fix" them
back to non-partitioned). The common workaround: after this migration,
add these three tables to `migrationLockFile`'s ignored tables, or more
simply, stop letting `migrate dev` auto-diff them — apply any future
column changes to these three via another hand-written raw migration
instead of editing `schema.prisma` for these specific tables.

## 4. Reading/writing geometry columns from Prisma Client

Every `Unsupported("geometry(...)")` field is invisible to the typed
client. Two patterns:

```js
// Write
await prisma.$executeRaw`
  UPDATE settlements
  SET geom = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)
  WHERE settlement_id = ${id}
`;

// Read (cast to GeoJSON so Node doesn't have to parse WKB)
const rows = await prisma.$queryRaw`
  SELECT settlement_id, name, ST_AsGeoJSON(geom) AS geom
  FROM settlements
  WHERE zone_id = ${zoneId}
`;

```
