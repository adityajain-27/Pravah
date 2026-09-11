import * as service from "./prediction.service.js";
import { ok } from "../../shared/utils/response.js";

export async function getSegmentRisk(req, res) {
  const result = await service.getSegmentRisk(req.params.id);
  res.json(ok(result));
}

export async function getHeatmap(req, res) {
  const rows = await service.getHeatmap(req.validatedQuery);
  res.json(ok(rows));
}

export async function refresh(req, res) {
  const result = await service.refreshScores(req.body.horizon);
  res.status(202).json(ok(result));
}
