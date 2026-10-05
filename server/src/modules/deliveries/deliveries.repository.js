import { Prisma } from "@prisma/client";
import prisma from "../../config/database.js";

// Fields safe to expose about a driver/current_driver — never the full
// User row (no password_hash, no otp columns, etc). Mirrors
// vehicle.repository.js#DRIVER_SELECT.
const DRIVER_SELECT = { user_id: true, name: true, phone: true, role: true };

const TRIP_INCLUDE = {
  shipment: true,
  vehicle: { include: { current_driver: { select: DRIVER_SELECT } } },
  driver: { select: DRIVER_SELECT },
};

// planned_route_geom / current_route_geom are `Unsupported("geometry(...)")`
// in schema.prisma, so they're invisible to the typed client entirely —
// every include/select above already silently omits them. They're read
// and written via the raw-SQL helpers below instead (RAW_SQL_NOTES.md §4).
// current_route_geom stays unwritten for now — that's a live re-route
// (from the vehicle's current GPS position, not creation-time), which is
// a different feature with no endpoint yet; only planned_route_geom is
// populated here, at trip creation.
//
// The osrm/pgRouting/violation-check logic below is deliberately
// duplicated from routing.repository.js rather than imported — this
// codebase's convention is that each module's repository owns its own
// Prisma access (see e.g. findPendingShipment/findAvailableVehicle above,
// which query shipments/vehicles directly rather than importing
// shipment.repository.js/vehicle.repository.js), and
// routing.repository.js#dijkstraWithLiveCost already sets the precedent
// of accepting duplication over cross-module imports for this exact cost
// function ("keep the two in sync by hand"). If the cost formula or
// violation rules change, update both routing.repository.js and this file.

// ETA heuristic per schema.prisma's own comment on Trip.eta: "osrm_duration
// x learned_multiplier". No real learned model for the demo, so a fixed
// buffer stands in — ETA_P90_MULTIPLIER is wider, since "90% chance of
// arriving by" needs more slack than a point estimate.
const ETA_MULTIPLIER = 1.15;
const ETA_P90_MULTIPLIER = 1.4;

// Trips have no district_id column, and neither does the shipment they
// carry (see shipment.repository.js) — district membership is a spatial
// question against the shipment's origin/dest. Rather than re-implement
// trip filtering (status/driver/vehicle) in raw SQL, this filters down to
// a scoped set of trip_ids first, then hands off to the typed client for
// the actual row shape (see `list`/`findById` below).
// districtId === null means unrestricted (admin / state_officer, per
// middleware/auth.middleware.js#districtScope).
function districtShipmentFilter(districtId) {
  if (districtId == null) return Prisma.sql`TRUE`;
  return Prisma.sql`
    EXISTS (
      SELECT 1 FROM shipments s
      JOIN administrative_zones z ON z.zone_id = ${districtId}
      WHERE s.shipment_id = t.shipment_id
        AND (ST_Within(s.origin_geom, z.geom) OR ST_Within(s.dest_geom, z.geom))
    )
  `;
}

function tripFilterConditions({ status, driver_id, vehicle_id }, districtId) {
  const conditions = [districtShipmentFilter(districtId)];
  if (status) conditions.push(Prisma.sql`t.status = ${status}::"TripStatus"`);
  if (driver_id) conditions.push(Prisma.sql`t.driver_id = ${driver_id}::uuid`);
  if (vehicle_id) conditions.push(Prisma.sql`t.vehicle_id = ${vehicle_id}`);
  return conditions;
}

export function findPendingShipment(shipment_id) {
  return prisma.shipment.findUnique({ where: { shipment_id } });
}

export function findAvailableVehicle(vehicle_id) {
  return prisma.vehicle.findUnique({ where: { vehicle_id } });
}

// Reused from vehicle.repository.js's pattern — confirm the target user
// exists and is actually a driver before handing them a trip.
export function findDriverUser(user_id) {
  return prisma.user.findUnique({
    where: { user_id },
    select: { user_id: true, role: true, name: true },
  });
}

// fcm_token for the assignment push. Kept out of DRIVER_SELECT above on
// purpose — that shape is what gets returned to API callers, and a device
// token has no business leaving the server in a trip payload.
export async function findDriverFcmToken(user_id) {
  if (!user_id) return null;
  const row = await prisma.user.findUnique({
    where: { user_id },
    select: { fcm_token: true },
  });
  return row?.fcm_token ?? null;
}

// Create + the two status cascades (shipment -> assigned, vehicle ->
// on_trip) as one transaction so a crash mid-way never leaves the fleet
// in an inconsistent state (e.g. a trip with no vehicle actually marked
// on_trip).
export async function create({ shipment_id, vehicle_id, driver_id, scheduled_departure_at }) {
  return prisma.$transaction(async (tx) => {
    const trip = await tx.trip.create({
      data: {
        shipment_id,
        vehicle_id,
        driver_id,
        status: "assigned",
        scheduled_departure_at: scheduled_departure_at ?? null,
      },
      include: TRIP_INCLUDE,
    });
    await tx.shipment.update({ where: { shipment_id }, data: { status: "assigned" } });
    await tx.vehicle.update({ where: { vehicle_id }, data: { status: "on_trip" } });
    return trip;
  });
}

// Hard-deletes trips and everything hanging off them, inside the caller's
// transaction so vehicles/shipments/users can reuse it. reroutes cascade in
// the DB; gps_pings must go (they'd block the delete); alerts are kept but
// unlinked. The shipment/vehicle the trip was holding are released again.
export async function purgeTrips(tx, where) {
  const trips = await tx.trip.findMany({ where, select: { trip_id: true, shipment_id: true, vehicle_id: true } });
  if (!trips.length) return 0;
  const tripIds = trips.map((t) => t.trip_id);
  const shipmentIds = trips.map((t) => t.shipment_id).filter((x) => x != null);
  const vehicleIds = trips.map((t) => t.vehicle_id).filter((x) => x != null);

  await tx.gpsPing.deleteMany({ where: { trip_id: { in: tripIds } } });
  await tx.alert.updateMany({ where: { trip_id: { in: tripIds } }, data: { trip_id: null } });
  await tx.trip.deleteMany({ where: { trip_id: { in: tripIds } } });
  await tx.shipment.updateMany({
    where: { shipment_id: { in: shipmentIds }, status: { in: ["assigned", "in_transit"] } },
    data: { status: "pending" },
  });
  await tx.vehicle.updateMany({
    where: { vehicle_id: { in: vehicleIds }, status: "on_trip" },
    data: { status: "available" },
  });
  return tripIds.length;
}

export function deleteTrip(trip_id) {
  return prisma.$transaction((tx) => purgeTrips(tx, { trip_id }));
}

export async function list({ where, districtId, skip, take }) {
  const conditions = tripFilterConditions(where, districtId);
  const whereClause = Prisma.join(conditions, " AND ");

  const idRows = await prisma.$queryRaw`
    SELECT t.trip_id FROM trips t
    WHERE ${whereClause}
    ORDER BY t.trip_id DESC
    OFFSET ${skip} LIMIT ${take}
  `;
  const ids = idRows.map((r) => r.trip_id);
  if (ids.length === 0) return [];

  const rows = await prisma.trip.findMany({
    where: { trip_id: { in: ids } },
    include: TRIP_INCLUDE,
  });
  // findMany({ in: [...] }) doesn't preserve order — reapply the raw
  // query's trip_id DESC ordering.
  const byId = new Map(rows.map((r) => [r.trip_id, r]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

export async function count({ where, districtId }) {
  const conditions = tripFilterConditions(where, districtId);
  const whereClause = Prisma.join(conditions, " AND ");
  const rows = await prisma.$queryRaw`
    SELECT COUNT(*)::int AS count FROM trips t WHERE ${whereClause}
  `;
  return rows[0].count;
}

// districtId === undefined skips scoping entirely (used for driver
// self-lookups and internal status-update reads, which aren't
// district-restricted). Pass null explicitly for "statewide", a real
// zone_id for "restricted" — same contract as
// shipment.repository.js#findById.
export async function findById(trip_id, districtId = undefined) {
  const conditions = [Prisma.sql`t.trip_id = ${trip_id}`];
  if (districtId !== undefined) conditions.push(districtShipmentFilter(districtId));

  const rows = await prisma.$queryRaw`
    SELECT t.trip_id FROM trips t
    WHERE ${Prisma.join(conditions, " AND ")}
    LIMIT 1
  `;
  if (rows.length === 0) return null;

  return prisma.trip.findUnique({ where: { trip_id }, include: TRIP_INCLUDE });
}

// Latest GPS ping for a trip. geom is read via raw SQL (Unsupported
// column, same as everywhere else that touches gps_pings/geometry).
export async function findLatestGpsPing(trip_id) {
  const rows = await prisma.$queryRaw`
    SELECT id, trip_id, vehicle_id, ts, speed_kmh::float8 AS speed_kmh, event_type,
           ST_AsGeoJSON(geom) AS geom
    FROM gps_pings
    WHERE trip_id = ${trip_id}
    ORDER BY ts DESC
    LIMIT 1
  `;
  return rows[0] ?? null;
}

export function updateStatus(trip_id, status) {
  return prisma.trip.update({
    where: { trip_id },
    data: { status },
    include: TRIP_INCLUDE,
  });
}

// Delivered is the one status transition with side effects elsewhere:
// actual_arrived_at gets stamped, the shipment cascades to delivered, and
// the vehicle is freed back up for the next trip. One transaction, same
// reasoning as `create` above.
export async function markDelivered(trip_id, shipment_id, vehicle_id) {
  return prisma.$transaction(async (tx) => {
    const trip = await tx.trip.update({
      where: { trip_id },
      data: { status: "delivered", actual_arrived_at: new Date() },
      include: TRIP_INCLUDE,
    });
    if (shipment_id != null) {
      await tx.shipment.update({ where: { shipment_id }, data: { status: "delivered" } });
    }
    if (vehicle_id != null) {
      await tx.vehicle.update({ where: { vehicle_id }, data: { status: "available" } });
    }
    return trip;
  });
}

// ─────────────────────────────────────────────────────────────────────────
// Route computation for trip creation — osrm/router first, pgRouting
// live-cost fallback. See the module-header comment on why this
// duplicates routing.repository.js instead of importing it.
// ─────────────────────────────────────────────────────────────────────────

// origin_geom/dest_geom are Unsupported() Points — pull lon/lat back out
// with ST_X/ST_Y so the coordinates can be handed to osrm.client.js in
// its expected {lat, lng} shape. Returns null if either point was never
// set (shipment created without geometry — shouldn't happen given
// shipment.validation.js, but this module doesn't assume it).
export async function getShipmentCoords(shipment_id) {
  const rows = await prisma.$queryRaw`
    SELECT ST_X(origin_geom) AS origin_lng, ST_Y(origin_geom) AS origin_lat,
           ST_X(dest_geom)   AS dest_lng,   ST_Y(dest_geom)   AS dest_lat
      FROM shipments
     WHERE shipment_id = ${shipment_id}
  `;
  const row = rows[0];
  if (!row || row.origin_lng == null || row.dest_lng == null) return null;
  return {
    origin: { lng: row.origin_lng, lat: row.origin_lat },
    destination: { lng: row.dest_lng, lat: row.dest_lat },
  };
}

// Same OSM-node-pair -> segment_id join as routing.repository.js.
export async function matchOsmNodesToSegments(nodeIds) {
  if (!nodeIds || nodeIds.length < 2) return [];
  const pairs = [];
  for (let i = 0; i < nodeIds.length - 1; i++) pairs.push(nodeIds[i], nodeIds[i + 1]);

  const rows = await prisma.$queryRaw`
    SELECT DISTINCT segment_id::text AS segment_id
      FROM segment_osm_nodes
     WHERE osm_node_id = ANY(${pairs}::bigint[])
  `;
  return rows.map((r) => BigInt(r.segment_id));
}

// Same post-validation as routing.repository.js#checkViolations: is any
// segment on the router/-returned route currently impassable, or does
// this specific vehicle violate a height/weight/bridge-load limit that
// router/'s truck profile doesn't know about (bridge_load_rating_t is our
// data, not OSM's).
export async function checkViolations(segmentIds, vehicle) {
  if (!segmentIds.length) return [];

  // vehicle.height_m/gvw_tonnes are Prisma Decimal objects, not plain
  // numbers (schema.prisma's usual gotcha — "Number(x) first," per
  // CLAUDE.md) — $queryRaw can't bind a Decimal instance as a parameter
  // ("Could not convert from JSON decimal value to PrismaValue"), which
  // made this throw on every vehicle that actually HAD dimensions set
  // (the null-dimension test vehicles never hit this path at all).
  const heightM = vehicle?.height_m != null ? Number(vehicle.height_m) : null;
  const gvwTonnes = vehicle?.gvw_tonnes != null ? Number(vehicle.gvw_tonnes) : null;

  const rows = await prisma.$queryRaw`
    SELECT s.segment_id::text AS segment_id, s.name, st.status
      FROM road_segments s
      LEFT JOIN segment_state st USING (segment_id)
     WHERE s.segment_id = ANY(${segmentIds}::bigint[])
       AND (
         st.status = 'impassable'
         OR (${heightM}::numeric IS NOT NULL AND s.max_height_m IS NOT NULL AND s.max_height_m < ${heightM})
         OR (${gvwTonnes}::numeric IS NOT NULL AND s.max_weight_t IS NOT NULL AND s.max_weight_t < ${gvwTonnes})
         OR (${gvwTonnes}::numeric IS NOT NULL AND s.bridge_load_rating_t IS NOT NULL AND s.bridge_load_rating_t < ${gvwTonnes})
       )
  `;
  return rows;
}

// Same live-cost Dijkstra as routing.repository.js#dijkstraWithLiveCost —
// the freshness-patch fallback when router/ is down, rejected by
// checkViolations, or the shipment has no reachable router/ route.
export async function dijkstraWithLiveCost({ originLon, originLat, destLon, destLat, gvwTonnes }) {
  const nearestSource = await findNearestNode(originLon, originLat);
  const nearestTarget = await findNearestNode(destLon, destLat);
  if (!nearestSource || !nearestTarget) return { path: [], duration_s: null };

  const rows = await prisma.$queryRaw`
    SELECT * FROM pgr_dijkstra(
      $$SELECT s.segment_id AS id, s.source_node AS source, s.target_node AS target,
          (s.length_m / GREATEST(s.practical_speed_kmh, 5))
          * CASE COALESCE(st.status::text, 'open')
              WHEN 'impassable'  THEN 1e9
              WHEN 'heavy_avoid' THEN 12
              WHEN 'soft_avoid'  THEN 3
              ELSE 1 END
          * (1 + 2.0 * COALESCE(st.predicted_risk_24h, 0))
          * (1 + 0.02 * COALESCE(s.avg_slope, 0))                     AS cost,
          -1 AS reverse_cost
        FROM road_segments s
        LEFT JOIN segment_state st USING (segment_id)
        WHERE (${gvwTonnes ?? null}::numeric IS NULL
               OR s.bridge_load_rating_t IS NULL
               OR s.bridge_load_rating_t >= ${gvwTonnes ?? null})$$,
      ${nearestSource}, ${nearestTarget}, directed := false
    )
  `;

  if (!rows.length) return { path: [], duration_s: null };

  const segmentIds = rows.map((r) => r.edge).filter((id) => id != null && id !== -1);
  const totalCost = rows.reduce((sum, r) => sum + Number(r.cost ?? 0), 0);
  // cost is numerically 1000x hours (length_m and speed_kmh don't share a
  // unit system) — seconds = cost * 3600 / 1000 = cost * 3.6.
  return { path: segmentIds.map((id) => BigInt(id)), duration_s: Math.round(totalCost * 3.6) };
}

async function findNearestNode(lon, lat) {
  const rows = await prisma.$queryRaw`
    SELECT node_id::text AS node_id
      FROM road_nodes
     ORDER BY geom <-> ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)
     LIMIT 1
  `;
  return rows[0]?.node_id ?? null;
}

// Writes the computed route onto the trip row plus the ETA heuristic.
// geometry is null on the pgRouting fallback path (a segment_id list
// isn't a ready LineString — same limitation noted in
// routing.service.js#findRoute), in which case only segment_ids/eta are
// updated and planned_route_geom is left as it was (null, on a freshly
// created trip).
// departAt is the trip's scheduled_departure_at when the dispatcher set
// one, otherwise now — an ETA for a trip leaving tomorrow morning has to
// count forward from that departure, not from the moment it was created,
// or the driver sees an arrival time already in the past.
export async function setPlannedRoute(trip_id, { geometry, segmentIds, duration_s, departAt }) {
  const segmentIdArray = (segmentIds ?? []).map((id) => id.toString());
  const base = departAt ? new Date(departAt).getTime() : Date.now();
  const eta = duration_s != null ? new Date(base + duration_s * 1000 * ETA_MULTIPLIER) : null;
  const eta_p90 = duration_s != null ? new Date(base + duration_s * 1000 * ETA_P90_MULTIPLIER) : null;

  if (geometry) {
    await prisma.$executeRaw`
      UPDATE trips
         SET planned_route_geom  = ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geometry)}), 4326),
             planned_segment_ids = ${segmentIdArray}::bigint[],
             eta                 = ${eta},
             eta_p90             = ${eta_p90}
       WHERE trip_id = ${trip_id}
    `;
  } else {
    await prisma.$executeRaw`
      UPDATE trips
         SET planned_segment_ids = ${segmentIdArray}::bigint[],
             eta                 = ${eta},
             eta_p90             = ${eta_p90}
       WHERE trip_id = ${trip_id}
    `;
  }
}

// Bulk read for presentation — planned_route_geom/current_route_geom are
// invisible to prisma.trip.findMany/findUnique (Unsupported columns), so
// list()/findById() above can't return them; service.js fetches this
// separately and merges it in, same pattern as findLatestGpsPing already
// does for a single trip. Bulk (ANY(...)) rather than per-row, so
// listTrips doesn't turn into an N+1.
export async function findPlannedRoutes(tripIds) {
  if (!tripIds.length) return new Map();
  const rows = await prisma.$queryRaw`
    SELECT trip_id,
           ST_AsGeoJSON(planned_route_geom) AS planned_route_geom,
           ST_AsGeoJSON(current_route_geom) AS current_route_geom,
           ST_Length(planned_route_geom::geography) / 1000 AS distance_km,
           -- current_route_geom only gets written when incidents.service.js
           -- reroutes the trip — distance_km above is ST_Length of the
           -- ORIGINAL plan, which reads stale (still the pre-disruption
           -- distance) once a reroute has actually changed the path.
           ST_Length(current_route_geom::geography) / 1000 AS current_distance_km
      FROM trips
     WHERE trip_id = ANY(${tripIds}::int[])
  `;
  return new Map(rows.map((r) => [r.trip_id, r]));
}

// Origin/destination as the driver app needs them: coordinates to draw,
// plus a human place name to print on the trip card ("Guwahati → Silchar"
// rather than two lat/lon pairs). The name is the nearest settlement to
// each endpoint — shipments store bare Points with no name column, and
// the <-> KNN operator against settlements.geom is the same nearest-
// neighbour lookup findNearestNode() already uses for road_nodes.
//
// Bulk (one query for every trip in the list) so listTrips doesn't become
// an N+1 the way a per-trip lookup would.
export async function findTripEndpoints(tripIds) {
  if (!tripIds.length) return new Map();
  const rows = await prisma.$queryRaw`
    SELECT t.trip_id,
           ST_X(s.origin_geom) AS origin_lng, ST_Y(s.origin_geom) AS origin_lat,
           ST_X(s.dest_geom)   AS dest_lng,   ST_Y(s.dest_geom)   AS dest_lat,
           (SELECT name FROM settlements
             WHERE geom IS NOT NULL
             ORDER BY geom <-> s.origin_geom LIMIT 1) AS origin_name,
           (SELECT name FROM settlements
             WHERE geom IS NOT NULL
             ORDER BY geom <-> s.dest_geom LIMIT 1) AS dest_name
      FROM trips t
      JOIN shipments s ON s.shipment_id = t.shipment_id
     WHERE t.trip_id = ANY(${tripIds}::int[])
  `;
  return new Map(rows.map((r) => [r.trip_id, r]));
}