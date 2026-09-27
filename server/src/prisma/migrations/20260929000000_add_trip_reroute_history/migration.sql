-- Reroute history ledger for trips.
--
-- Trip.current_route_geom is overwritten in place on every reroute
-- (incidents.repository.js#updateTripReroute), so a trip rerouted more
-- than once loses the true immediately-prior path — only the ORIGINAL
-- dispatch-time plan (planned_route_geom) stayed comparable. This table
-- is the append-only fix: one row per reroute, carrying both sides of the
-- before/after comparison plus the distance/duration delta and the
-- disruption that caused it, so the old-vs-new path overlay on the
-- Dispatch/Command Center maps stays correct through any number of
-- sequential reroutes.

-- CreateTable
CREATE TABLE "trip_reroutes" (
    "reroute_id"            SERIAL NOT NULL,
    "trip_id"               INTEGER NOT NULL,
    "disruption_id"         INTEGER,
    "previous_route_geom"   geometry(LineString, 4326),
    "new_route_geom"        geometry(LineString, 4326),
    "previous_distance_km"  DECIMAL(8, 2),
    "new_distance_km"       DECIMAL(8, 2),
    "previous_duration_s"   INTEGER,
    "new_duration_s"        INTEGER,
    "reason"                VARCHAR(255),
    "created_at"            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trip_reroutes_pkey" PRIMARY KEY ("reroute_id")
);

-- CreateIndex
CREATE INDEX "trip_reroutes_trip_id_idx" ON "trip_reroutes"("trip_id");

-- CreateIndex
CREATE INDEX "trip_reroutes_disruption_id_idx" ON "trip_reroutes"("disruption_id");

-- AddForeignKey
ALTER TABLE "trip_reroutes" ADD CONSTRAINT "trip_reroutes_trip_id_fkey"
    FOREIGN KEY ("trip_id") REFERENCES "trips"("trip_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_reroutes" ADD CONSTRAINT "trip_reroutes_disruption_id_fkey"
    FOREIGN KEY ("disruption_id") REFERENCES "disruptions"("disruption_id") ON DELETE SET NULL ON UPDATE CASCADE;
