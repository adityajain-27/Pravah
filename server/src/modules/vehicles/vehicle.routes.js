import { Router } from "express";
import * as c from "./vehicle.controller.js";
import * as v from "./vehicle.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";

const r = Router();

// Roles that can see the fleet broadly. Drivers are deliberately excluded
// here — they only ever see the one vehicle assigned to them, via /me or
// /:id (the latter 404s for a driver on any vehicle that isn't theirs; see
// vehicle.service.js#getVehicleForUser).
const FLEET_VIEWERS = ["admin", "logistician", "state_officer", "district_officer", "pwd_engineer"];
const FLEET_MANAGERS = ["admin", "logistician"];

r.use(requireAuth);

r.post("/", requireRole(...FLEET_MANAGERS), validate({ body: v.createVehicleSchema }), c.create);

r.get("/", requireRole(...FLEET_VIEWERS), validate({ query: v.listQuerySchema }), c.list);

// Must be registered before "/:id" or "me" would be parsed as an id.
r.get("/me", requireRole("driver"), c.getMine);

r.get(
  "/:id",
  requireRole(...FLEET_VIEWERS, "driver"),
  validate({ params: v.idParamSchema }),
  c.getById,
);

r.patch(
  "/:id",
  requireRole(...FLEET_MANAGERS),
  validate({ params: v.idParamSchema, body: v.updateVehicleSchema }),
  c.update,
);

r.patch(
  "/:id/status",
  requireRole(...FLEET_MANAGERS),
  validate({ params: v.idParamSchema, body: v.updateStatusSchema }),
  c.updateStatus,
);

r.patch(
  "/:id/driver",
  requireRole(...FLEET_MANAGERS),
  validate({ params: v.idParamSchema, body: v.assignDriverSchema }),
  c.assignDriver,
);

r.delete(
  "/:id",
  requireRole(...FLEET_MANAGERS),
  validate({ params: v.idParamSchema, query: v.removeQuerySchema }),
  c.remove,
);

export default r;
