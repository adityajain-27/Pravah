import * as service from "./alerts.service.js";
import { ok, paginated } from "../../shared/utils/response.js";

export async function list(req, res) {
  const { page, limit, severity, type } = req.validatedQuery;
  const { rows, total } = await service.listAlerts({
    page,
    limit,
    severity,
    type,
    districtId: req.scope?.districtId,
  });
  res.json(paginated(rows, { page, limit, total }));
}

export async function getById(req, res) {
  const alert = await service.getAlertById(req.params.id);
  res.json(ok(alert));
}

// Called by field_intelligence, not by any end-user client — see
// alerts.routes.js (requireInternalAuth, not requireAuth) and
// alerts.service.js#ingestMlEvent.
export async function ingest(req, res) {
  const result = await service.ingestMlEvent(req.body);
  res.status(202).json(ok(result));
}
