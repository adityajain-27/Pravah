import { Router } from "express";
import * as c from "./user.controller.js";
import * as v from "./user.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth, requireRole, districtScope } from "../../middleware/auth.middleware.js";

const r = Router();

r.get(
  "/",
  requireAuth,
  requireRole("admin", "state_officer", "district_officer"),
  districtScope,
  validate({ query: v.listQuerySchema }),
  c.list,
);

r.post(
  "/",
  requireAuth,
  requireRole("admin"),
  validate({ body: v.createSchema }),
  c.create,
);

r.get(
  "/:id",
  requireAuth,
  districtScope,
  validate({ params: v.idParamSchema }),
  c.getById,
);

r.patch(
  "/:id",
  requireAuth,
  validate({ params: v.idParamSchema, body: v.updateAsAdminSchema }),
  c.update,
);

r.patch(
  "/:id/role",
  requireAuth,
  requireRole("admin"),
  validate({ params: v.idParamSchema, body: v.updateRoleSchema }),
  c.updateRole,
);

r.get(
  "/:id/reliability",
  requireAuth,
  districtScope,
  validate({ params: v.idParamSchema }),
  c.getReliability,
);

r.delete(
  "/:id",
  requireAuth,
  requireRole("admin"),
  validate({ params: v.idParamSchema }),
  c.remove,
);

export default r;
