import { Router } from "express";
import * as c from "./routing.controller.js";
import * as v from "./routing.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth } from "../../middleware/auth.middleware.js";

const r = Router();

// Any authenticated role can request a route — a driver planning their
// own trip needs this as much as a logistician planning a dispatch.
r.use(requireAuth);

r.post("/", validate({ body: v.findRouteSchema }), c.findRoute);
r.get("/:requestId", validate({ params: v.requestIdParamSchema }), c.getById);

export default r;
