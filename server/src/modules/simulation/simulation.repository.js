import prisma from "../../config/database.js";

// planned_route_geom/current_route_geom are Unsupported(geometry) columns —
// invisible to the typed client, same as everywhere else that touches them
// (deliveries.repository.js, gps.repository.js). Duplicated here rather than
// imported, per this codebase's convention that each module owns its own
// Prisma access.
export async function findTripRoute(trip_id) {
  const rows = await prisma.$queryRaw`
    SELECT t.trip_id, t.vehicle_id, t.driver_id,
           ST_AsGeoJSON(t.current_route_geom) AS current_route_geom,
           ST_AsGeoJSON(t.planned_route_geom) AS planned_route_geom
      FROM trips t
     WHERE t.trip_id = ${trip_id}
     LIMIT 1
  `;
  return rows[0] ?? null;
}

// Reset wipes the demo trail, not just the in-memory timer — without this,
// gps_pings rows from a prior run stay forever and a "reset" trip still
// shows the old trail on the map, which defeats the point of a reset for
// re-running the demo cleanly.
export async function deletePingsForTrip(trip_id) {
  await prisma.$executeRaw`DELETE FROM gps_pings WHERE trip_id = ${trip_id}`;
}
