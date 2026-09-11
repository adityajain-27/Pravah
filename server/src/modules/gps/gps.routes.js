import { Router } from "express";
import * as c from "./gps.controller.js";
import * as v from "./gps.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth, requireRole } from "../../middleware/auth.middleware.js";

const r = Router();

// Same viewer set as vehicles/deliveries — dispatch-facing roles that need
// to see live positions on a map.
const FLEET_VIEWERS = ["admin", "logistician", "state_officer", "district_officer", "pwd_engineer"];

r.use(requireAuth);

// Ingestion — the driver app (or its offline-sync flush) posting its own
// position. Not opened to FLEET_VIEWERS: they read, they don't write pings.
r.post("/pings", requireRole("driver", "admin"), validate({ body: v.createPingSchema }), c.createPing);

r.post(
  "/pings/batch",
  requireRole("driver", "admin"),
  validate({ body: v.batchPingSchema }),
  c.createPingsBatch,
);

r.get(
  "/vehicles/:vehicleId/latest",
  requireRole(...FLEET_VIEWERS, "driver"),
  validate({ params: v.vehicleIdParamSchema }),
  c.latestForVehicle,
);

r.get(
  "/trips/:tripId/history",
  requireRole(...FLEET_VIEWERS, "driver"),
  validate({ params: v.tripIdParamSchema, query: v.historyQuerySchema }),
  c.historyForTrip,
);

export default r;
