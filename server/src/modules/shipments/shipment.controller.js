import * as service from "./shipment.service.js";
import { ok, paginated } from "../../shared/utils/response.js";

export async function create(req, res) {
  const result = await service.createShipment(req.body);
  res.status(201).json(ok(result));
}

export async function list(req, res) {
  const { page, limit, status, commodity_type, priority } = req.validatedQuery;
  const { rows, total } = await service.listShipments(
    { page, limit, status, commodity_type, priority },
    req.scope,
  );
  res.json(paginated(rows, { page, limit, total }));
}

export async function getById(req, res) {
  const result = await service.getShipmentForUser(req.params.id, req.scope);
  res.json(ok(result));
}

export async function update(req, res) {
  const result = await service.updateShipment(req.params.id, req.body);
  res.json(ok(result));
}

export async function cancel(req, res) {
  const result = await service.cancelShipment(req.params.id);
  res.json(ok(result));
}

export async function remove(req, res) {
  const result = await service.deleteShipment(req.params.id);
  res.json(ok(result));
}
