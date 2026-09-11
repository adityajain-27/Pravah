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

// Separate router for the ML ingest webhook — mounted at a different base
// path (see routes/index.js: "/internal/alerts") so it never sits behind
// requireAuth above. field_intelligence has no end-user JWT to send.
export const internalAlertsRouter = Router();
internalAlertsRouter.post(
  "/ingest",
  requireInternalAuth,
  validate({ body: v.ingestAlertSchema }),
  c.ingest,
);
