-- Read-tracking for notifications, needed by PATCH /notifications/:id/read
-- (modules/notifications). Additive-only column, safe to run against a
-- live table — nothing reads or writes it until the app code above does.
ALTER TABLE notifications ADD COLUMN read_at TIMESTAMP;

-- alerts.geom had no spatial index (missed in the original
-- postgis_indexes_and_partitions pass documented in RAW_SQL_NOTES.md §2).
-- Needed now that shared/utils/geofence.js#findDriversNearPoint runs
-- ST_DWithin against it on every critical/emergency alert fan-out.
CREATE INDEX IF NOT EXISTS idx_alerts_geom ON alerts USING GIST (geom);
