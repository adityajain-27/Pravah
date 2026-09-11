import { Router } from "express";
import * as c from "./alerts.controller.js";
import * as v from "./alerts.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth, districtScope } from "../../middleware/auth.middleware.js";
import { requireInternalAuth } from "../../middleware/internal-auth.middleware.js";

const r = Router();

// Every authenticated role can see alerts — a driver needs to know about
// a blocked road as much as a district officer does. districtScope still
// runs so a future district-filtered query (see alerts.service.js TODO)
// has req.scope ready without another auth-layer change.
r.use(requireAuth, districtScope);

r.get("/", validate({ query: v.listQuerySchema }), c.list);
r.get("/:id", validate({ params: v.idParamSchema }), c.getById);

export default r;

// Separate router for internal-only webhooks/triggers — mounted at a
// different base path (see routes/index.js: "/internal/alerts") so these
// never sit behind requireAuth above. Neither field_intelligence nor an
// ops cron job has an end-user JWT to send.
export const internalAlertsRouter = Router();

internalAlertsRouter.post(
  "/ingest",
  requireInternalAuth,
  validate({ body: v.ingestAlertSchema }),
  c.ingest,
);

// Manual SACHET poll trigger — see alerts.controller.js#syncGovernmentAlerts.
// No request body: it re-polls every state configured in env.SACHET_STATES.
internalAlertsRouter.post(
  "/sync-government",
  requireInternalAuth,
  c.syncGovernmentAlerts,
);
