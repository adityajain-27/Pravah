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

// Not implemented — see the 501 handlers' comments in
// situational-awareness.controller.js for why.
r.get("/connectivity", c.getConnectivity);
r.get("/accessibility", c.getAccessibility);

export default r;
