import { Router } from "express";
import * as c from "./situational-awareness.controller.js";
import * as v from "./situational-awareness.validation.js";
import { validate } from "../../middleware/validation.middleware.js";

const r = Router();

// Public, no auth — same reasoning as infrastructure/roads and incidents:
// this is dashboard/situational data (PS requirement (g)), not gated
// behind a login.
r.get("/supply-gaps", validate({ query: v.supplyGapsQuerySchema }), c.getSupplyGaps);
r.get("/bottlenecks", validate({ query: v.bottlenecksQuerySchema }), c.getBottlenecks);

// District-level scores precomputed by ai_server (dist_connectivity.py ->
// `districts` table, every 30 min). Read-only.
r.get("/connectivity", validate({ query: v.connectivityQuerySchema }), c.getConnectivity);
r.get("/accessibility", validate({ query: v.accessibilityQuerySchema }), c.getAccessibility);

export default r;
