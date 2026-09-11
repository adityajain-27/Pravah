import { AppError } from "../../shared/errors/app.error.js";
import * as repo from "./deliveries.repository.js";

// planned_segment_ids is BigInt[] in Postgres/Prisma — BigInt doesn't
// survive JSON.stringify, so stringify each element for the API response.
function present(trip) {
  if (!trip) return trip;
  return {
    ...trip,
    planned_segment_ids: trip.planned_segment_ids?.map((n) => n.toString()) ?? null,
    // See deliveries.repository.js's note above TRIP_INCLUDE: these two
    // columns are Unsupported(geometry) and never written by this module
    // (osrm.client.js is an empty stub). Surfaced explicitly as null so
    // API consumers can rely on the key existing rather than it being
    // silently missing. TODO: populate from a real route computation once
    // OSRM integration lands.
    planned_route_geom: null,
    current_route_geom: null,
  };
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
  return present(trip);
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

  return { rows: rows.map(present), page, limit, total };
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

  const latestPing = await repo.findLatestGpsPing(trip_id);
  return { ...present(trip), latest_gps_ping: presentGpsPing(latestPing) };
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
    return present(updated);
  }

  const updated = await repo.updateStatus(trip_id, status);
  return present(updated);
}