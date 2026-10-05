import * as service from "./vehicle.service.js";
import { ok, paginated } from "../../shared/utils/response.js";

export async function create(req, res) {
  const result = await service.createVehicle(req.body);
  res.status(201).json(ok(result));
}

export async function list(req, res) {
  const { page, limit, status, type } = req.validatedQuery;
  const { rows, total } = await service.listVehicles({ page, limit, status, type });
  res.json(paginated(rows, { page, limit, total }));
}

export async function getById(req, res) {
  const result = await service.getVehicleForUser(req.params.id, req.user);
  res.json(ok(result));
}

export async function getMine(req, res) {
  const result = await service.getMyVehicle(req.user.id);
  res.json(ok(result));
}

export async function update(req, res) {
  const result = await service.updateVehicle(req.params.id, req.body);
  res.json(ok(result));
}

export async function updateStatus(req, res) {
  const result = await service.updateStatus(req.params.id, req.body.status);
  res.json(ok(result));
}

export async function assignDriver(req, res) {
  const result = await service.assignDriver(req.params.id, req.body.driver_id);
  res.json(ok(result));
}

export async function remove(req, res) {
  // Default stays the soft deactivate; ?permanent=true really deletes.
  const result = req.validatedQuery.permanent
    ? await service.deleteVehicle(req.params.id)
    : await service.deactivateVehicle(req.params.id);
  res.json(ok(result));
}
