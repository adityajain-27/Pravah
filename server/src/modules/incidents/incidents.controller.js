import * as service from "./incidents.service.js";
import { ok, paginated } from "../../shared/utils/response.js";

export async function list(req, res) {
  const { page, limit, zone_id, type, status, min_confidence } = req.validatedQuery;
  const { rows, total } = await service.listDisruptions({ page, limit, zone_id, type, status, min_confidence });
  res.json(paginated(rows, { page, limit, total }));
}

// The demo screen: full evidence ledger + confidence breakdown.
export async function getById(req, res) {
  const disruption = await service.getDisruptionWithEvidence(req.params.id);
  res.json(ok(disruption));
}

export async function addEvidence(req, res) {
  const result = await service.addEvidence(req.params.id, req.body, req.user);
  res.status(201).json(ok(result));
}

export async function updateStatus(req, res) {
  const disruption = await service.updateStatus(req.params.id, req.body.status);
  res.json(ok(disruption));
}

export async function getImpact(req, res) {
  const impact = await service.getImpact(req.params.id);
  res.json(ok(impact));
}

export async function createDisruption(req, res) {
  const result = await service.createDisruptionAndRerouteTrucks(req.body, req.user);
  res.status(201).json(ok(result));
}

export async function deleteDisruption(req, res) {
  const result = await service.deleteDisruption(req.params.id);
  res.json(ok(result));
}

export async function deleteAllDisruptions(req, res) {
  const result = await service.deleteAllDisruptions();
  res.json(ok(result));
}
