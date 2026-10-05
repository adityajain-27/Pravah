import { Router } from "express";
import * as c from "./deliveries.controller.js";
import * as v from "./deliveries.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth, requireRole, districtScope } from "../../middleware/auth.middleware.js";

const r = Router();

// Create/assign a trip is a dispatch decision. logistician is the role the
// module spec names, but the assign flow lives in the web Command Center,
// which middleware.ts admits only admin/state_officer/district_officer —
// so logistician-only meant literally nobody could create a trip through
// the UI. district_officer matches shipment.routes.js#SHIPMENT_MANAGERS
// (whoever can create the shipment can dispatch it), and admin is the
// blanket override it is everywhere else in this codebase.
const TRIP_CREATORS = ["logistician", "district_officer", "admin"];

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

// Same creators as trip assignment — retrying route computation is a
// dispatch action, not something a driver or read-only viewer does.
r.post(
  "/:id/retry-route",
  requireRole(...TRIP_CREATORS),
  districtScope,
  validate({ params: v.idParamSchema }),
  c.retryRoute,
);

// Reroute history for a trip — same viewer set as GET /:id (the old-vs-new
// path overlay on the Dispatch/Command Center maps reads this).
r.get(
  "/:id/reroutes",
  requireRole(...TRIP_VIEWERS, "driver"),
  districtScope,
  validate({ params: v.idParamSchema }),
  c.getReroutes,
);

// Permanent delete, for clearing test data. Same roles as creating a trip.
r.delete(
  "/:id",
  requireRole(...TRIP_CREATORS),
  validate({ params: v.idParamSchema }),
  c.remove,
);

export default r;