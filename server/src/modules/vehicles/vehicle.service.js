import { AppError } from "../../shared/errors/app.error.js";
import * as repo from "./vehicle.repository.js";

// NOTE (flagged, not implemented here): gvw_tonnes vs. a bridge's
// bridge_load_rating_t is a route-feasibility check, not a vehicle-record
// check — a vehicle is only "too heavy" relative to a specific bridge on a
// specific route. That belongs in trip-creation logic (modules/deliveries or
// wherever trips get built), once a route/segment list exists to check it
// against. Nothing here should grow a "max weight" validation.

export async function createVehicle(dto) {
  return repo.create({
    reg_no: dto.reg_no.toUpperCase(),
    type: dto.type,
    gvw_tonnes: dto.gvw_tonnes,
    height_m: dto.height_m,
    width_m: dto.width_m,
    device_id: dto.device_id,
    status: dto.status ?? "available",
  });
}

export async function listVehicles({ page, limit, status, type }) {
  const where = {
    ...(status ? { status } : {}),
    ...(type ? { type } : {}),
  };
  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    repo.list({ where, skip, take: limit }),
    repo.count(where),
  ]);

  return { rows, page, limit, total };
}

// Shared by GET /:id and anything else that needs "can this user see this
// vehicle": staff roles see any vehicle; a driver may only see the vehicle
// currently assigned to them.
export async function getVehicleForUser(vehicle_id, requester) {
  const vehicle = await repo.findById(vehicle_id);
  if (!vehicle) throw AppError.notFound("Vehicle not found");

  if (requester.role === "driver" && vehicle.current_driver_id !== requester.id) {
    // 404, not 403 — a driver probing other vehicle IDs shouldn't be able
    // to tell "exists but not mine" apart from "doesn't exist".
    throw AppError.notFound("Vehicle not found");
  }
  return vehicle;
}

export async function getMyVehicle(driver_id) {
  const vehicle = await repo.findByDriverId(driver_id);
  if (!vehicle) throw AppError.notFound("No vehicle currently assigned to you");
  return vehicle;
}

export async function updateVehicle(vehicle_id, dto) {
  const vehicle = await repo.findById(vehicle_id);
  if (!vehicle) throw AppError.notFound("Vehicle not found");

  return repo.update(vehicle_id, {
    ...dto,
    reg_no: dto.reg_no ? dto.reg_no.toUpperCase() : undefined,
  });
}

export async function updateStatus(vehicle_id, status) {
  const vehicle = await repo.findById(vehicle_id);
  if (!vehicle) throw AppError.notFound("Vehicle not found");

  // A vehicle mid-trip shouldn't be silently pulled offline/into
  // maintenance out from under an active delivery — that's a dispatch
  // decision (end/reassign the trip first), not a status-field write.
  if (vehicle.status === "on_trip" && status !== "on_trip" && status !== "available") {
    throw AppError.conflict(
      `Vehicle is on_trip; end or reassign its trip before setting status to ${status}`,
    );
  }

  return repo.update(vehicle_id, { status });
}

export async function assignDriver(vehicle_id, driver_id) {
  const vehicle = await repo.findById(vehicle_id);
  if (!vehicle) throw AppError.notFound("Vehicle not found");

  if (driver_id === null) {
    return repo.update(vehicle_id, { current_driver_id: null });
  }

  const driver = await repo.findDriverUser(driver_id);
  if (!driver) throw AppError.notFound("Driver not found");
  if (driver.role !== "driver") {
    throw AppError.badRequest(`User ${driver.name} does not have the driver role`);
  }

  const elsewhere = await repo.findVehicleAssignedToDriver(driver_id, vehicle_id);
  if (elsewhere) {
    throw AppError.conflict(
      `Driver is already assigned to vehicle ${elsewhere.reg_no}`,
    );
  }

  return repo.update(vehicle_id, { current_driver_id: driver_id });
}

export async function deactivateVehicle(vehicle_id) {
  const vehicle = await repo.findById(vehicle_id);
  if (!vehicle) throw AppError.notFound("Vehicle not found");
  if (vehicle.status === "on_trip") {
    throw AppError.conflict("Vehicle is on_trip; end or reassign its trip before deactivating");
  }
  return repo.deactivate(vehicle_id);
}

export async function deleteVehicle(vehicle_id) {
  const vehicle = await repo.findById(vehicle_id);
  if (!vehicle) throw AppError.notFound("Vehicle not found");
  const trips_removed = await repo.hardDelete(vehicle_id);
  return { deleted: true, trips_removed };
}
