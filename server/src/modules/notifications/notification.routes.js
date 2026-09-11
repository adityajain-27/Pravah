import { Router } from "express";
import * as c from "./notification.controller.js";
import * as v from "./notification.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth } from "../../middleware/auth.middleware.js";

const r = Router();

r.use(requireAuth);

r.get("/me", validate({ query: v.listQuerySchema }), c.listMine);
r.patch("/:id/read", validate({ params: v.idParamSchema }), c.markRead);

export default r;
