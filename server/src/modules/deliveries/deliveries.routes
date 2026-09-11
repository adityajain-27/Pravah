import { Router } from "express";
import * as c from "./deliveries.controller.js";
import * as v from "./deliveries.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth, requireRole, districtScope } from "../../middleware/auth.middleware.js";

const r = Router();

// Create/assign a trip is a dispatch decision — logistician only, per
// module spec (mirrors the narrow write-role split in
// shipment.routes.js#SHIPMENT_MANAGERS).
const TRIP_CREATORS = ["logistician"];

// Read is the wider set of staff roles who need visibility into fleet
// movement, scoped to their district via districtScope below (admin /
// state_officer see everything). Drivers can read too, but only ever
// their own trips — enforced in deliveries.service.js, not here, since
// "own trip" isn't a role check.
const TRIP_VIEWERS = ["admin", "state_officer", "district_officer", "pwd_engineer", "logistician"];

// Status updates are driver-facing (their own trip only, enforced in
// deliveries.service.js#updateTripStatus) or admin, per module spec.
const TRIP_STATUS_UPDATERS = ["driver", "admin"];

r.use(requireAuth);

r.post("/", requireRole(...TRIP_CREATORS), validate({ body: v.createTripSchema }), c.create);

r.get(
  "/",
  requireRole(...TRIP_VIEWERS, "driver"),
  districtScope,
  validate({ query: v.listQuerySchema }),
  c.list,
);

r.get(
  "/:id",
  requireRole(...TRIP_VIEWERS, "driver"),
  districtScope,
  validate({ params: v.idParamSchema }),
  c.getById,
);

r.patch(
  "/:id/status",
  requireRole(...TRIP_STATUS_UPDATERS),
  validate({ params: v.idParamSchema, body: v.updateStatusSchema }),
  c.updateStatus,
);

export default r;