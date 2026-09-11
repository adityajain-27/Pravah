import { Router } from "express";
import * as c from "./road.controller.js";
import * as v from "./road.validation.js";
import { validate } from "../../../middleware/validation.middleware.js";
import { requireAuth, requireRole } from "../../../middleware/auth.middleware.js";

const r = Router();

// Officer manual override — same role set field-report.routes.js and
// incidents.routes.js use for "can move a segment's status directly".
const STATE_WRITERS = ["admin", "state_officer", "district_officer", "pwd_engineer"];

// Read is public, no auth — road/bridge passability is public-safety
// information (PS requirement (g): dashboards), same reasoning a public
// traffic map doesn't gate viewing behind a login.
r.get("/segments", validate({ query: v.bboxQuerySchema }), c.segmentsInBbox);
r.get("/state", validate({ query: v.stateQuerySchema }), c.stateInBbox);
r.get("/segments/:id", validate({ params: v.segmentIdParamSchema }), c.getById);

r.patch(
  "/segments/:id/state",
  requireAuth,
  requireRole(...STATE_WRITERS),
  validate({ params: v.segmentIdParamSchema, body: v.updateStateSchema }),
  c.updateState,
);

export default r;
