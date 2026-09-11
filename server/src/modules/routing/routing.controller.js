import * as service from "./routing.service.js";
import { ok } from "../../shared/utils/response.js";

export async function findRoute(req, res) {
  const result = await service.findRoute(req.body, req.user);
  res.status(201).json(ok(result));
}

export async function getById(req, res) {
  const result = await service.getRequestById(req.params.requestId);
  res.json(ok(result));
}
