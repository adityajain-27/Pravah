import { AppError } from "../../shared/errors/app.error.js";
import * as repo from "./shipment.repository.js";

// repo rows come back with origin_geom/dest_geom as GeoJSON strings
// (ST_AsGeoJSON) so this module never has to know about WKB/PostGIS —
// reshape to the { lat, lng } shape the API accepts on the way in.
function toLatLng(geoJsonString) {
  if (!geoJsonString) return null;
  const { coordinates } = JSON.parse(geoJsonString);
  const [lng, lat] = coordinates;
  return { lat, lng };
}

function present(row) {
  if (!row) return row;
  const { origin_geom, dest_geom, ...rest } = row;
  return { ...rest, origin: toLatLng(origin_geom), dest: toLatLng(dest_geom) };
}

export async function createShipment(dto) {
  const row = await repo.create(dto);
  return present(row);
}

export async function listShipments({ page, limit, status, commodity_type, priority }, scope) {
  const where = { status, commodity_type, priority };
  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    repo.list({ where, districtId: scope.districtId, skip, take: limit }),
    repo.count({ where, districtId: scope.districtId }),
  ]);

  return { rows: rows.map(present), page, limit, total };
}

// Read path is district-scoped (per districtScope middleware): a
// district-restricted requester gets a 404, not a 403, for a shipment
// outside their district — same "don't confirm existence" reasoning as
// vehicle.service.js#getVehicleForUser.
export async function getShipmentForUser(shipment_id, scope) {
  const shipment = await repo.findById(shipment_id, scope.districtId);
  if (!shipment) throw AppError.notFound("Shipment not found");
  return present(shipment);
}

// Write paths (update/cancel) are for logistician / district_officer and
// are deliberately not district-scoped here — dispatch may need to manage
// a shipment whose origin or destination sits outside the manager's own
// district. Only the read/list side is restricted.
export async function updateShipment(shipment_id, dto) {
  const existing = await repo.findById(shipment_id);
  if (!existing) throw AppError.notFound("Shipment not found");

  if (existing.status === "cancelled" || existing.status === "delivered") {
    throw AppError.conflict(
      `Shipment is ${existing.status}; it can no longer be edited`,
    );
  }

  const updated = await repo.update(shipment_id, dto);
  return present(updated);
}

export async function cancelShipment(shipment_id) {
  const existing = await repo.findById(shipment_id);
  if (!existing) throw AppError.notFound("Shipment not found");

  if (existing.status === "delivered") {
    throw AppError.conflict("Shipment is already delivered; it cannot be cancelled");
  }
  if (existing.status === "cancelled") {
    throw AppError.conflict("Shipment is already cancelled");
  }
  // A shipment already in_transit still gets cancelled here (dispatch may
  // need to recall a load); pulling its trip is a separate, deliveries-
  // module concern, same boundary vehicle.service.js draws around trips.

  const updated = await repo.updateStatus(shipment_id, "cancelled");
  return present(updated);
}

export async function deleteShipment(shipment_id) {
  const existing = await repo.findById(shipment_id);
  if (!existing) throw AppError.notFound("Shipment not found");
  const trips_removed = await repo.hardDelete(shipment_id);
  return { deleted: true, trips_removed };
}
