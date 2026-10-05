import { logger } from "../../config/logger.js";
import { AppError } from "../../shared/errors/app.error.js";
import * as osrmClient from "../../integrations/osrm/osrm.client.js";
import { emitToUser } from "../../integrations/websocket/ws.emitter.js";
import { sendPush } from "../../integrations/push/fcm.client.js";
import { getTripReroutes } from "../incidents/incidents.service.js";
import * as repo from "./deliveries.repository.js";

// planned_segment_ids is BigInt[] in Postgres/Prisma — BigInt doesn't
// survive JSON.stringify, so stringify each element for the API response.
// planned_route_geom/current_route_geom are Unsupported(geometry) columns,
// invisible to the typed client that fetched `trip` — routeRow is a
// separate raw-SQL fetch (repo.findPlannedRoutes) every call site below
// merges in explicitly, so the key always exists in the response even
// when there's genuinely no route yet (null, not missing).
function present(trip, routeRow, endpointRow) {
  if (!trip) return trip;
  return {
    ...trip,
    planned_segment_ids: trip.planned_segment_ids?.map((n) => n.toString()) ?? null,
    // Origin/destination for the driver app's trip card — place names plus
    // raw coordinates, from repo.findTripEndpoints (the shipment's Points,
    // which are Unsupported() columns and so invisible to the typed
    // client's `shipment` include above).
    origin_name: endpointRow?.origin_name ?? null,
    destination_name: endpointRow?.dest_name ?? null,
    origin: endpointRow?.origin_lat != null
      ? { lat: endpointRow.origin_lat, lng: endpointRow.origin_lng }
      : null,
    destination: endpointRow?.dest_lat != null
      ? { lat: endpointRow.dest_lat, lng: endpointRow.dest_lng }
      : null,
    // Straight from ST_Length on the planned route — null until a route
    // has actually been computed (pgRouting fallback writes no geometry).
    distance_km: routeRow?.distance_km != null ? Number(routeRow.distance_km.toFixed(1)) : null,
    // Distance of current_route_geom, NOT the original plan — stays null
    // until a reroute has actually happened, same "explicit key, not
    // missing" convention as current_route_geom itself.
    current_distance_km: routeRow?.current_distance_km != null ? Number(routeRow.current_distance_km.toFixed(1)) : null,
    planned_route_geom: routeRow?.planned_route_geom ? JSON.parse(routeRow.planned_route_geom) : null,
    // current_route_geom is written by incidents.service.js#updateTripReroute
    // when a disruption reroutes this truck's live position to its
    // destination — it's the road actually being driven now, distinct from
    // the plan made at dispatch time.
    current_route_geom: routeRow?.current_route_geom ? JSON.parse(routeRow.current_route_geom) : null,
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
async function computeAndPersistRoute(trip_id, shipment_id, vehicle, departAt) {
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
        departAt,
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
  await repo.setPlannedRoute(trip_id, {
    geometry: null,
    segmentIds: pg.path,
    duration_s: pg.duration_s,
    departAt,
  });
}

function presentGpsPing(ping) {
  if (!ping) return null;
  return { ...ping, id: ping.id.toString() };
}

async function presentTripWithRoute(trip_id, districtId = undefined) {
  const trip = await repo.findById(trip_id, districtId);
  const [routeRow, endpointRow] = await Promise.all([
    repo.findPlannedRoutes([trip_id]).then((m) => m.get(trip_id)),
    repo.findTripEndpoints([trip_id]).then((m) => m.get(trip_id)),
  ]);
  return present(trip, routeRow, endpointRow);
}

// Manual retry for a trip whose route never got persisted at creation —
// both engines can fail in the same narrow window (router/ down or the
// circuit breaker open from a flaky connection, pgRouting blocked by an
// incomplete road_nodes import) and computeAndPersistRoute swallows that
// per Plan.md §7.2's "degrade gracefully" stance, leaving the trip
// permanently routeless with no way to recover short of a DB write. This
// re-runs the exact same computation against the trip's already-committed
// shipment/vehicle — nothing about the trip itself changes, only whether
// planned_route_geom finally gets populated.
export async function retryRoute(trip_id, districtId) {
  const trip = await repo.findById(trip_id, districtId);
  if (!trip) throw AppError.notFound("Trip not found");

  await computeAndPersistRoute(trip.trip_id, trip.shipment_id, trip.vehicle, trip.scheduled_departure_at);

  return presentTripWithRoute(trip.trip_id, districtId);
}

export async function createTrip({ shipment_id, vehicle_id, driver_id, scheduled_departure_at }) {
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

  const trip = await repo.create({ shipment_id, vehicle_id, driver_id, scheduled_departure_at });

  try {
    await computeAndPersistRoute(trip.trip_id, shipment_id, vehicle, scheduled_departure_at);
  } catch (err) {
    // Route computation is best-effort — the trip itself is already
    // committed (shipment/vehicle cascades included), so a failure here
    // logs and moves on rather than surfacing a 500 for an otherwise
    // successful trip creation.
    logger.error({ err, trip_id: trip.trip_id }, "route computation failed — trip still created without a planned route");
  }

  const result = await presentTripWithRoute(trip.trip_id);

  // Tell the driver, best-effort — a failed notification must not fail an
  // otherwise-committed assignment, same stance as route computation above.
  try {
    await notifyDriverOfAssignment(result);
  } catch (err) {
    logger.error({ err, trip_id: trip.trip_id }, "driver assignment notification failed — trip still created");
  }

  return result;
}

// Push the new assignment straight at the driver over both channels the
// app already listens on:
//   ws   — "trip:assigned" on their user:<id> room, for a driver with the
//          app open (picked up by client/mobile/src/services/socket.ts)
//   push — FCM, for a driver with the app backgrounded/closed
//
// Deliberately NOT routed through notification.service.js#fanOutForAlert:
// that path requires an Alert row, and AlertType has no "trip_assigned"
// value — adding one is an enum migration for what is a direct, one-
// recipient message, not a geofenced disruption broadcast. So this sends
// direct and writes no Alert/Notification row.
async function notifyDriverOfAssignment(trip) {
  const route = [trip.origin_name, trip.destination_name].filter(Boolean).join(" → ");
  const departs = trip.scheduled_departure_at
    ? new Date(trip.scheduled_departure_at).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  emitToUser(trip.driver_id, "trip:assigned", {
    trip_id: trip.trip_id,
    status: trip.status,
    origin_name: trip.origin_name,
    destination_name: trip.destination_name,
    scheduled_departure_at: trip.scheduled_departure_at,
    eta_p90: trip.eta_p90,
    distance_km: trip.distance_km,
  });

  const driverToken = await repo.findDriverFcmToken(trip.driver_id);
  if (!driverToken) return;

  await sendPush({
    token: driverToken,
    title: "New trip assigned",
    body: departs
      ? `${route || `Trip #${trip.trip_id}`} — depart ${departs}`
      : `${route || `Trip #${trip.trip_id}`} — depart now`,
    data: { trip_id: trip.trip_id, type: "trip_assigned" },
  });
}

// A driver only ever sees their own trips, regardless of what they pass
// as driver_id/district — that's enforced here, not by role middleware,
// since "own trip" isn't a role check. Every other viewer role is
// district-scoped as usual (districtScope middleware).
export async function deleteTrip(trip_id) {
  const existing = await repo.findById(trip_id);
  if (!existing) throw AppError.notFound("Trip not found");
  await repo.deleteTrip(trip_id);
  return { deleted: true, trips_removed: 1 };
}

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

  const tripIds = rows.map((r) => r.trip_id);
  const [routeMap, endpointMap] = await Promise.all([
    repo.findPlannedRoutes(tripIds),
    repo.findTripEndpoints(tripIds),
  ]);
  return {
    rows: rows.map((r) => present(r, routeMap.get(r.trip_id), endpointMap.get(r.trip_id))),
    page,
    limit,
    total,
  };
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

  const [latestPing, routeRow, endpointRow] = await Promise.all([
    repo.findLatestGpsPing(trip_id),
    repo.findPlannedRoutes([trip_id]).then((m) => m.get(trip_id)),
    repo.findTripEndpoints([trip_id]).then((m) => m.get(trip_id)),
  ]);
  return {
    ...present(trip, routeRow, endpointRow),
    latest_gps_ping: presentGpsPing(latestPing),
  };
}


// Same "own trip only" gate as getTripForUser above — the reroute history
// endpoint carries the same driver-visibility concern GET /:id already
// enforces, so this can't just call incidents.service.js#getTripReroutes
// unguarded.
export async function getReroutesForUser(trip_id, requester, scope) {
  const isDriver = requester.role === "driver";
  const trip = await repo.findById(trip_id, isDriver ? undefined : scope.districtId);
  if (!trip) throw AppError.notFound("Trip not found");
  if (isDriver && trip.driver_id !== requester.id) {
    throw AppError.notFound("Trip not found");
  }
  return getTripReroutes(trip_id);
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

  const updated =
    status === "delivered"
      ? // Cascades: actual_arrived_at stamped, shipment -> delivered,
        // vehicle -> available. See deliveries.repository.js#markDelivered.
        await repo.markDelivered(trip_id, trip.shipment_id, trip.vehicle_id)
      : await repo.updateStatus(trip_id, status);

  const [routeRow, endpointRow] = await Promise.all([
    repo.findPlannedRoutes([trip_id]).then((m) => m.get(trip_id)),
    repo.findTripEndpoints([trip_id]).then((m) => m.get(trip_id)),
  ]);
  return present(updated, routeRow, endpointRow);
}