import { Router } from "express";
import * as c from "./prediction.controller.js";
import * as v from "./prediction.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";

const r = Router();

// Read is public, no auth — same reasoning as infrastructure/roads and
// incidents: predicted risk is public-safety information for the map, not
// gated behind a login.
r.get("/segments/:id", validate({ params: v.segmentIdParamSchema }), c.getSegmentRisk);
r.get("/heatmap", validate({ query: v.heatmapQuerySchema }), c.getHeatmap);

// docs/SERVER_PLAN.md §8.9: admin-only manual trigger for the batch job
// (the demo button) — not something any other role should be able to fire
// on demand against the ML service.
r.post(
  "/refresh",
  requireAuth,
  requireRole("admin"),
  validate({ body: v.refreshBodySchema }),
  c.refresh,
);

export default r;
