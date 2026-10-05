import prisma from "../../config/database.js";
import { purgeTrips } from "../deliveries/deliveries.repository.js";

// Fields safe to expose about the currently-assigned driver — never the
// full User row (no password_hash, no otp columns, etc).
const DRIVER_SELECT = { user_id: true, name: true, phone: true, role: true };

export function create(data) {
  return prisma.vehicle.create({
    data,
    include: { current_driver: { select: DRIVER_SELECT } },
  });
}

export function list({ where, skip, take }) {
  return prisma.vehicle.findMany({
    where,
    skip,
    take,
    orderBy: { vehicle_id: "desc" },
    include: { current_driver: { select: DRIVER_SELECT } },
  });
}

export function count(where) {
  return prisma.vehicle.count({ where });
}

export function findById(vehicle_id) {
  return prisma.vehicle.findUnique({
    where: { vehicle_id },
    include: { current_driver: { select: DRIVER_SELECT } },
  });
}

// A driver's "my vehicle" view — whichever vehicle currently has them as
// current_driver. Nothing in the schema stops more than one row pointing at
// the same driver (current_driver_id isn't unique), so this returns the
// most recently touched one rather than assuming exactly one match.
export function findByDriverId(driver_id) {
  return prisma.vehicle.findFirst({
    where: { current_driver_id: driver_id },
    orderBy: { vehicle_id: "desc" },
    include: { current_driver: { select: DRIVER_SELECT } },
  });
}

export function update(vehicle_id, data) {
  return prisma.vehicle.update({
    where: { vehicle_id },
    data,
    include: { current_driver: { select: DRIVER_SELECT } },
  });
}

// Used before assigning a driver: confirm the target user exists and is
// actually a driver before we let anyone hand them a vehicle.
export function findDriverUser(user_id) {
  return prisma.user.findUnique({
    where: { user_id },
    select: { user_id: true, role: true, name: true },
  });
}

// A driver should not be the current_driver on two vehicles at once.
// excludeVehicleId lets a "reassign to the same vehicle" no-op pass.
export function findVehicleAssignedToDriver(driver_id, excludeVehicleId) {
  return prisma.vehicle.findFirst({
    where: {
      current_driver_id: driver_id,
      vehicle_id: { not: excludeVehicleId },
    },
  });
}

// "Delete" never removes the row — trips and gps_pings reference
// vehicle_id, and losing that history to a hard delete would break audit
// trails and any past trip's ability to show what vehicle it used. Instead
// this deactivates: status -> offline, driver unassigned.
export function deactivate(vehicle_id) {
  return prisma.vehicle.update({
    where: { vehicle_id },
    data: { status: "offline", current_driver_id: null },
    include: { current_driver: { select: DRIVER_SELECT } },
  });
}

// Permanent delete: its trips and GPS history go with it.
export function hardDelete(vehicle_id) {
  return prisma.$transaction(async (tx) => {
    const trips_removed = await purgeTrips(tx, { vehicle_id });
    await tx.gpsPing.deleteMany({ where: { vehicle_id } });
    await tx.vehicle.delete({ where: { vehicle_id } });
    return trips_removed;
  });
}
