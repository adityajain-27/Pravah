import { Router } from "express";
import * as c from "./simulation.controller.js";
import * as v from "./simulation.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";

const r = Router();

// Demo-only control surface, admin-gated — every trip in this project is
// test data, so there's no "is this trip real" check to make (per the
// approved plan). Not opened to any staff role beyond admin: starting a
// sim as a non-admin officer would let them fabricate a driver's GPS
// trail, which is a very different thing from viewing one.
r.use(requireAuth, requireRole("admin"));

r.post(
  "/:tripId/start",
  validate({ params: v.tripIdParamSchema, body: v.startSchema }),
  c.start,
);

r.post("/:tripId/stop", validate({ params: v.tripIdParamSchema }), c.stop);

r.post("/:tripId/reset", validate({ params: v.tripIdParamSchema }), c.reset);

r.get("/:tripId/status", validate({ params: v.tripIdParamSchema }), c.status);

export default r;
