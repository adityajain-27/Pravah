import { Router } from "express";
import * as c from "./incidents.controller.js";
import * as v from "./incidents.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth, requireRole, optionalAuth } from "../../middleware/auth.middleware.js";

const r = Router();

// Same set field-report.routes.js uses for confirm/reject — officer-type
// roles are the ones allowed to add manual evidence or override status.
const DISRUPTION_MANAGERS = ["admin", "state_officer", "district_officer", "pwd_engineer"];

// Frontend disruption creation: 1km buffer geom, speed reduction to 0.7%, OSRM webhook & 1-by-1 truck rerouting
r.post("/", optionalAuth, validate({ body: v.createDisruptionSchema }), c.createDisruption);
r.post("/buffer-reroute", optionalAuth, validate({ body: v.createDisruptionSchema }), c.createDisruption);

// Read is public, no auth — a disruption's status/confidence is
// public-safety information (same reasoning as infrastructure/roads),
// not gated behind a login.
r.get("/", validate({ query: v.listQuerySchema }), c.list);
r.get("/:id", validate({ params: v.idParamSchema }), c.getById);
r.get("/:id/impact", validate({ params: v.idParamSchema }), c.getImpact);

r.post(
  "/:id/evidence",
  requireAuth,
  requireRole(...DISRUPTION_MANAGERS),
  validate({ params: v.idParamSchema, body: v.addEvidenceSchema }),
  c.addEvidence,
);

r.patch(
  "/:id/status",
  requireAuth,
  requireRole(...DISRUPTION_MANAGERS),
  validate({ params: v.idParamSchema, body: v.updateStatusSchema }),
  c.updateStatus,
);

r.delete("/", optionalAuth, c.deleteAllDisruptions);
r.delete("/all", optionalAuth, c.deleteAllDisruptions);

r.delete(
  "/:id",
  optionalAuth,
  validate({ params: v.idParamSchema }),
  c.deleteDisruption,
);

export default r;
