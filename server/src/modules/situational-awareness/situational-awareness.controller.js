import * as service from "./situational-awareness.service.js";
import { ok } from "../../shared/utils/response.js";

export async function getSupplyGaps(req, res) {
  const rows = await service.getSupplyGaps(req.validatedQuery);
  res.json(ok(rows));
}

export async function getBottlenecks(req, res) {
  const rows = await service.getBottlenecks(req.validatedQuery);
  res.json(ok(rows));
}

// Both read the `districts` table, which ai_server's dist_connectivity job
// refreshes every 30 minutes — nothing is computed inside the request.
export async function getConnectivity(req, res) {
  const { rows, meta } = await service.getConnectivity(req.validatedQuery);
  res.json(ok(rows, meta));
}

export async function getAccessibility(req, res) {
  const { rows, meta } = await service.getAccessibility(req.validatedQuery);
  res.json(ok(rows, meta));
}
