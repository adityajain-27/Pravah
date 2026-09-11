import * as service from "./road.service.js";
import { ok, paginated } from "../../../shared/utils/response.js";

export async function list(req, res) {
  const { page, limit, zone_id, status, highway } = req.validatedQuery;
  const { rows, total } = await service.listRoadSegments({ page, limit, zone_id, status, highway });
  res.json(paginated(rows, { page, limit, total }));
}

export async function getById(req, res) {
  const result = await service.getRoadSegment(req.params.id);
  res.json(ok(result));
}

export async function updateState(req, res) {
  const result = await service.updateRoadState(req.params.id, req.body);
  res.json(ok(result));
}
