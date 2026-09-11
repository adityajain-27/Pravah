import { Router } from "express";
import * as c from "./bridge.controller.js";
import * as v from "./bridge.validation.js";
import { validate } from "../../../middleware/validation.middleware.js";
import { requireAuth, requireRole } from "../../../middleware/auth.middleware.js";

const r = Router();

// pwd_engineer owns bridge structural data; admin/state/district officers
// can also correct it, everyone authenticated can read it (routing/safety).
const RATING_WRITERS = ["admin", "state_officer", "district_officer", "pwd_engineer"];

r.use(requireAuth);

r.get("/", validate({ query: v.listQuerySchema }), c.list);

r.get("/:id", validate({ params: v.idParamSchema }), c.getById);

r.patch(
  "/:id",
  requireRole(...RATING_WRITERS),
  validate({ params: v.idParamSchema, body: v.updateRatingSchema }),
  c.updateRating,
);

export default r;
