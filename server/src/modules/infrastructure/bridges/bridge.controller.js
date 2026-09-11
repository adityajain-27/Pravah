import * as service from "./bridge.service.js";
import { ok, paginated } from "../../../shared/utils/response.js";

export async function list(req, res) {
  const { page, limit, zone_id, max_load_rating_t } = req.validatedQuery;
  const { rows, total } = await service.listBridges({ page, limit, zone_id, max_load_rating_t });
  res.json(paginated(rows, { page, limit, total }));
}

export async function getById(req, res) {
  const result = await service.getBridge(req.params.id);
  res.json(ok(result));
}

export async function updateRating(req, res) {
  const result = await service.updateBridgeRating(req.params.id, req.body);
  res.json(ok(result));
}
