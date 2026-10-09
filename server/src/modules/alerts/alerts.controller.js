import * as service from "./alerts.service.js";
import { pollAllStates } from "./government-alert.poller.js";
import { ok, paginated } from "../../shared/utils/response.js";

export async function list(req, res) {
  const { page, limit, severity, type, source } = req.validatedQuery;
  const { rows, total } = await service.listAlerts({
    page,
    limit,
    severity,
    type,
    source,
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

// Manual trigger for the SACHET poll loop — for testing/demo without
// waiting on SACHET_POLL_INTERVAL_MS, and for ops to force a refresh.
// Same internal-auth gate as /ingest (see alerts.routes.js): this isn't
// something an end-user client should be able to call.
export async function syncGovernmentAlerts(req, res) {
  const result = await pollAllStates();
  res.status(202).json(ok(result));
}
