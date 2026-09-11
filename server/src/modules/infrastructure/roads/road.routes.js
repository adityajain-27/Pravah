import { Router } from "express";
import * as c from "./road.controller.js";
import * as v from "./road.validation.js";
import { validate } from "../../../middleware/validation.middleware.js";
import { requireAuth, requireRole } from "../../../middleware/auth.middleware.js";

const r = Router();

// Anyone authenticated can read road network state (drivers routing around
// hazards need this as much as officers reviewing it).
const STATE_WRITERS = ["admin", "state_officer", "district_officer", "pwd_engineer"];

r.use(requireAuth);

r.get("/", validate({ query: v.listQuerySchema }), c.list);

r.get("/:id", validate({ params: v.idParamSchema }), c.getById);

r.patch(
  "/:id/state",
  requireRole(...STATE_WRITERS),
  validate({ params: v.idParamSchema, body: v.updateStateSchema }),
  c.updateState,
);

export default r;
