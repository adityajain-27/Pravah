import { logger } from "../../config/logger.js";
import { AppError } from "../../shared/errors/app.error.js";
import * as osrmClient from "../../integrations/osrm/osrm.client.js";
import * as repo from "./deliveries.repository.js";

// planned_segment_ids is BigInt[] in Postgres/Prisma — BigInt doesn't
// survive JSON.stringify, so stringify each element for the API response.
// planned_route_geom/current_route_geom are Unsupported(geometry) columns,
// invisible to the typed client that fetched `trip` — routeRow is a
// separate raw-SQL fetch (repo.findPlannedRoutes) every call site below
// merges in explicitly, so the key always exists in the response even
// when there's genuinely no route yet (null, not missing).
function present(trip, routeRow) {
  if (!trip) return trip;
  return {
    ...trip,
    planned_segment_ids: trip.planned_segment_ids?.map((n) => n.toString()) ?? null,
    planned_route_geom: routeRow?.planned_route_geom ? JSON.parse(routeRow.planned_route_geom) : null,
    // current_route_geom is a live re-route from the vehicle's current
    // position — no endpoint recomputes this yet, so it's always null for
    // now regardless of routeRow (kept as an explicit key, not removed,
    // so consumers don't have to special-case its absence later).
    current_route_geom: null,
  };
}

// Best-effort route computation at trip creation: router/ first
// (annotated with OSM nodes, post-validated against this vehicle's
// height/weight/bridge limits), falling back to pgRouting's live-cost
// Dijkstra if router/ is down or its route is rejected — same two-step
// as routing.service.js#findRoute, persisted onto the trip row instead of
// a route_requests entry. Failure here (missing geometry, both engines
// unreachable) never blocks trip creation — Plan.md §7.2's "degrade
// gracefully" stance, same as routing.service.js's own fallback chain.
async function computeAndPersistRoute(trip_id, shipment_id, vehicle) {
  const coords = await repo.getShipmentCoords(shipment_id);
  if (!coords) {
    logger.warn({ trip_id, shipment_id }, "shipment has no origin/destination geometry — trip created without a planned route");
    return;
  }

  let osrmResult = null;
  try {
    osrmResult = await osrmClient.route({ origin: coords.origin, destination: coords.destination });
  } catch (err) {
    logger.warn({ err, trip_id }, "router/ unavailable at trip creation — falling through to pgRouting");
  }

  const bestOsrmRoute = osrmResult?.routes?.[0];
  if (bestOsrmRoute) {
    const nodeIds = (bestOsrmRoute.legs ?? []).flatMap((leg) => leg.annotation?.nodes ?? []);
    const segmentIds = await repo.matchOsmNodesToSegments(nodeIds);
    const violations = await repo.checkViolations(segmentIds, vehicle);

    if (violations.length === 0) {
      await repo.setPlannedRoute(trip_id, {
        geometry: bestOsrmRoute.geometry ?? null,
        segmentIds,
        duration_s: bestOsrmRoute.duration != null ? Math.round(bestOsrmRoute.duration) : null,
      });
      return;
    }
    logger.info({ trip_id, violations: violations.length }, "router/ route rejected for this vehicle, falling through to pgRouting");
  }

  const pg = await repo.dijkstraWithLiveCost({
    originLon: coords.origin.lng, originLat: coords.origin.lat,
    destLon: coords.destination.lng, destLat: coords.destination.lat,
    gvwTonnes: vehicle?.gvw_tonnes ? Number(vehicle.gvw_tonnes) : null,
  });

  if (!pg.path.length) {
    logger.warn({ trip_id }, "no route found by router/ or pgRouting — trip created without a planned route");
    return;
  }

  // pgRouting's path is a segment_id list, not a ready LineString (same
  // gap noted in routing.service.js) — geometry stays null, only
  // segment_ids/eta get written.
  await repo.setPlannedRoute(trip_id, { geometry: null, segmentIds: pg.path, duration_s: pg.duration_s });
}

function presentGpsPing(ping) {
  if (!ping) return null;
  return { ...ping, id: ping.id.toString() };
}

export async function createTrip({ shipment_id, vehicle_id, driver_id }) {
  const shipment = await repo.findPendingShipment(shipment_id);
  if (!shipment) throw AppError.notFound("Shipment not found");
  if (shipment.status !== "pending") {
    throw AppError.conflict(
      `Shipment is ${shipment.status}; only a pending shipment can be assigned a trip`,
    );
  }

  const vehicle = await repo.findAvailableVehicle(vehicle_id);
  if (!vehicle) throw AppError.notFound("Vehicle not found");
  if (vehicle.status !== "available") {
    throw AppError.conflict(
      `Vehicle is ${vehicle.status}; only an available vehicle can be assigned`,
    );
  }

  const driver = await repo.findDriverUser(driver_id);
  if (!driver) throw AppError.notFound("Driver not found");
  if (driver.role !== "driver") {
    throw AppError.badRequest(`User ${driver.name} does not have the driver role`);
  }

  const trip = await repo.create({ shipment_id, vehicle_id, driver_id });

  try {
    await computeAndPersistRoute(trip.trip_id, shipment_id, vehicle);
  } catch (err) {
    // Route computation is best-effort — the trip itself is already
    // committed (shipment/vehicle cascades included), so a failure here
    // logs and moves on rather than surfacing a 500 for an otherwise
    // successful trip creation.
    logger.error({ err, trip_id: trip.trip_id }, "route computation failed — trip still created without a planned route");
  }

  const withRoute = await repo.findById(trip.trip_id);
  const routeRow = (await repo.findPlannedRoutes([trip.trip_id])).get(trip.trip_id);
  return present(withRoute, routeRow);
}

// A driver only ever sees their own trips, regardless of what they pass
// as driver_id/district — that's enforced here, not by role middleware,
// since "own trip" isn't a role check. Every other viewer role is
// district-scoped as usual (districtScope middleware).
export async function listTrips({ page, limit, status, driver_id, vehicle_id }, requester, scope) {
  const isDriver = requester.role === "driver";
  const where = {
    status,
    driver_id: isDriver ? requester.id : driver_id,
    vehicle_id,
  };
  const districtId = isDriver ? null : scope.districtId;
  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    repo.list({ where, districtId, skip, take: limit }),
    repo.count({ where, districtId }),
  ]);

  const routeMap = await repo.findPlannedRoutes(rows.map((r) => r.trip_id));
  return { rows: rows.map((r) => present(r, routeMap.get(r.trip_id))), page, limit, total };
}

// Shared "can this user see this trip" check: staff roles are
// district-scoped as usual; a driver may only see their own trip — 404,
// not 403, on someone else's, same "don't confirm existence" reasoning as
// vehicle.service.js#getVehicleForUser.
export async function getTripForUser(trip_id, requester, scope) {
  const isDriver = requester.role === "driver";
  const trip = await repo.findById(trip_id, isDriver ? undefined : scope.districtId);
  if (!trip) throw AppError.notFound("Trip not found");
  if (isDriver && trip.driver_id !== requester.id) {
    throw AppError.notFound("Trip not found");
  }

  const [latestPing, routeRow] = await Promise.all([
    repo.findLatestGpsPing(trip_id),
    repo.findPlannedRoutes([trip_id]).then((m) => m.get(trip_id)),
  ]);
  return { ...present(trip, routeRow), latest_gps_ping: presentGpsPing(latestPing) };
}


export async function updateTripStatus(trip_id, requester, status) {
  const trip = await repo.findById(trip_id);
  if (!trip) throw AppError.notFound("Trip not found");

  if (requester.role === "driver" && trip.driver_id !== requester.id) {
    throw AppError.notFound("Trip not found");
  }
  if (trip.status === "delivered") {
    throw AppError.conflict("Trip is already delivered; its status can no longer change");
  }

  if (status === "delivered") {
    // Cascades: actual_arrived_at stamped, shipment -> delivered,
    // vehicle -> available. See deliveries.repository.js#markDelivered.
    const updated = await repo.markDelivered(trip_id, trip.shipment_id, trip.vehicle_id);
    const routeRow = (await repo.findPlannedRoutes([trip_id])).get(trip_id);
    return present(updated, routeRow);
  }

  const updated = await repo.updateStatus(trip_id, status);
  const routeRow = (await repo.findPlannedRoutes([trip_id])).get(trip_id);
  return present(updated, routeRow);
}