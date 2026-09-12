-- Dispatcher-set departure time for a trip.
--
-- Until now a trip was implicitly "starts now" — created, routed, and the
-- driver was expected to leave immediately. The dashboard's assign flow
-- lets a dispatcher schedule it instead ("leave Guwahati 06:00 on the
-- 14th"), which is what the driver app shows on the trip card.
--
-- Nullable and additive: every existing trip row keeps working unchanged
-- (NULL = "depart now", same behaviour as before this column existed), so
-- this is safe to run against a live table with no backfill.
ALTER TABLE trips ADD COLUMN IF NOT EXISTS scheduled_departure_at TIMESTAMP;

-- The driver app's "my upcoming trips" query orders by this column
-- (deliveries.repository.js#list), and dispatch lists filter on it.
CREATE INDEX IF NOT EXISTS trips_scheduled_departure_at_idx
    ON trips (scheduled_departure_at);
