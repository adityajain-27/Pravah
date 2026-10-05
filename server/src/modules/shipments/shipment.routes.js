import { Router } from "express";
import * as c from "./shipment.controller.js";
import * as v from "./shipment.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth, requireRole, districtScope } from "../../middleware/auth.middleware.js";

const r = Router();

// Create/manage (write) is deliberately narrow — dispatch decisions. admin
// is included as the blanket override this codebase uses everywhere else
// (vehicles, users, etc.) — the Central Authority console's own /shipments
// page is admin-only otherwise, so without this an admin can view every
// shipment but never create one there.
const SHIPMENT_MANAGERS = ["logistician", "district_officer", "admin"];

// Read is the wider set of roles who need visibility into supply
// movement, scoped to their district via districtScope below (admin /
// state_officer see everything, per middleware/auth.middleware.js).
const SHIPMENT_VIEWERS = [
  "admin",
  "state_officer",
  "district_officer",
  "pwd_engineer",
  "logistician",
];

r.use(requireAuth);

r.post("/", requireRole(...SHIPMENT_MANAGERS), validate({ body: v.createShipmentSchema }), c.create);

r.get(
  "/",
  requireRole(...SHIPMENT_VIEWERS),
  districtScope,
  validate({ query: v.listQuerySchema }),
  c.list,
);

r.get(
  "/:id",
  requireRole(...SHIPMENT_VIEWERS),
  districtScope,
  validate({ params: v.idParamSchema }),
  c.getById,
);

r.patch(
  "/:id",
  requireRole(...SHIPMENT_MANAGERS),
  validate({ params: v.idParamSchema, body: v.updateShipmentSchema }),
  c.update,
);

r.patch(
  "/:id/cancel",
  requireRole(...SHIPMENT_MANAGERS),
  validate({ params: v.idParamSchema }),
  c.cancel,
);

// Permanent delete, for clearing test data (cancel is the soft version).
r.delete(
  "/:id",
  requireRole(...SHIPMENT_MANAGERS),
  validate({ params: v.idParamSchema }),
  c.remove,
);

export default r;
