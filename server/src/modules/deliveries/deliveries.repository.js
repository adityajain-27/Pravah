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
// every include/select above already silently omits them. This module
// never writes them either, since osrm.client.js is still an empty stub;
// deliveries.service.js#present fills them in as an explicit `null` for
// the API response instead of a raw INSERT/UPDATE. TODO: once
// osrm.client.js exists, route creation through $queryRaw per
// prisma/RAW_SQL_NOTES.md §4 to populate these (and `eta`) for real.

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

// Create + the two status cascades (shipment -> assigned, vehicle ->
// on_trip) as one transaction so a crash mid-way never leaves the fleet
// in an inconsistent state (e.g. a trip with no vehicle actually marked
// on_trip).
export async function create({ shipment_id, vehicle_id, driver_id }) {
  return prisma.$transaction(async (tx) => {
    const trip = await tx.trip.create({
      data: { shipment_id, vehicle_id, driver_id, status: "assigned" },
      include: TRIP_INCLUDE,
    });
    await tx.shipment.update({ where: { shipment_id }, data: { status: "assigned" } });
    await tx.vehicle.update({ where: { vehicle_id }, data: { status: "on_trip" } });
    return trip;
  });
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