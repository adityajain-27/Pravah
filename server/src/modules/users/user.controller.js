import * as service from "./user.service.js";
import { ok, paginated } from "../../shared/utils/response.js";

export async function list(req, res) {
  const { rows, total } = await service.list(req.validatedQuery, req.scope);
  res.json(paginated(rows, { ...req.validatedQuery, total }));
}

export async function create(req, res) {
  const user = await service.create(req.body);
  res.status(201).json(ok(user));
}

export async function getById(req, res) {
  const user = await service.getById(req.params.id, req.user, req.scope);
  res.json(ok(user));
}

export async function update(req, res) {
  const user = await service.updateProfile(req.params.id, req.body, req.user);
  res.json(ok(user));
}

export async function updateRole(req, res) {
  const user = await service.updateRole(req.params.id, req.body.role, req.user);
  res.json(ok(user));
}

export async function getReliability(req, res) {
  const result = await service.getReliability(req.params.id, req.user, req.scope);
  res.json(ok(result));
}

export async function remove(req, res) {
  const result = await service.deleteUser(req.params.id, req.user);
  res.json(ok(result));
}
