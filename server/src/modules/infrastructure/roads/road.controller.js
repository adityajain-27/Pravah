import * as service from "./road.service.js";
import { ok } from "../../../shared/utils/response.js";

export async function segmentsInBbox(req, res) {
  const rows = await service.getSegmentsInBbox(req.validatedQuery);
  res.json(ok(rows));
}

export async function stateInBbox(req, res) {
  const rows = await service.getStateInBbox(req.validatedQuery);
  res.json(ok(rows));
}

export async function getById(req, res) {
  const segment = await service.getSegmentById(req.params.id);
  res.json(ok(segment));
}

export async function updateState(req, res) {
  const result = await service.updateSegmentState(req.params.id, req.body);
  res.json(ok(result));
}
