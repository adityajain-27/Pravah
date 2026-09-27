import * as service from "./simulation.service.js";
import { ok } from "../../shared/utils/response.js";

export async function start(req, res) {
  const result = await service.start(req.params.tripId, req.body);
  res.status(201).json(ok(result));
}

export async function stop(req, res) {
  const result = service.stop(req.params.tripId);
  res.json(ok(result));
}

export async function reset(req, res) {
  const result = await service.reset(req.params.tripId);
  res.json(ok(result));
}

export async function status(req, res) {
  const result = service.status(req.params.tripId);
  res.json(ok(result));
}
