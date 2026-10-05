import * as service from "./deliveries.service.js";
import { ok, paginated } from "../../shared/utils/response.js";

export async function create(req, res) {
  const result = await service.createTrip(req.body);
  res.status(201).json(ok(result));
}

export async function list(req, res) {
  const { page, limit, status, driver_id, vehicle_id } = req.validatedQuery;
  const { rows, total } = await service.listTrips(
    { page, limit, status, driver_id, vehicle_id },
    req.user,
    req.scope,
  );
  res.json(paginated(rows, { page, limit, total }));
}

export async function getById(req, res) {
  const result = await service.getTripForUser(req.params.id, req.user, req.scope);
  res.json(ok(result));
}

export async function updateStatus(req, res) {
  const result = await service.updateTripStatus(req.params.id, req.user, req.body.status);
  res.json(ok(result));
}

export async function retryRoute(req, res) {
  const result = await service.retryRoute(req.params.id, req.scope.districtId);
  res.json(ok(result));
}

export async function getReroutes(req, res) {
  const result = await service.getReroutesForUser(req.params.id, req.user, req.scope);
  res.json(ok(result));
}
export async function remove(req, res) {
  const result = await service.deleteTrip(req.params.id);
  res.json(ok(result));
}
