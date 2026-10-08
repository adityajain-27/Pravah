import { Router } from "express";
import * as c from "./field-report.controller.js";
import * as v from "./field-report.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth, requireRole, districtScope } from "../../middleware/auth.middleware.js";
import { requireInternalAuth } from "../../middleware/internal-auth.middleware.js";

const r = Router();

// Confirm/reject moves the reporter's reliability prior — only officer-type
// roles get to make that call, same set user.service.js#OFFICER_ROLES uses
// for "can look at someone else's data at all".
const REPORT_VERIFIERS = ["admin", "state_officer", "district_officer"];

r.use(requireAuth);

// Step 1 of the photo flow: get a presigned R2 PUT URL + the key to
// reference in submitReportSchema's photo_keys. Anyone who can submit a
// report can request one — same authorization as the submit itself.
r.post(
  "/photo-upload-url",
  validate({ body: v.photoUploadUrlSchema }),
  c.getPhotoUploadUrl,
);

// Anyone authenticated can submit — a citizen report is the whole point of
// this module, not a privileged action.
r.post("/", validate({ body: v.submitReportSchema }), c.submit);

r.get(
  "/",
  requireRole(...REPORT_VERIFIERS),
  districtScope,
  validate({ query: v.listQuerySchema }),
  c.list,
);

// Reports submitted by the logged-in user (any role). MUST stay above "/:id",
// otherwise "mine" is parsed as an id and fails validation.
r.get("/mine", validate({ query: v.listQuerySchema }), c.listMine);

// docs/SERVER_PLAN.md §8.3: single-report GET is requireAuth only, no
// district restriction — a report that's already visible on the map is
// visible to any authenticated user by id, same as list is restricted but
// single lookup isn't (mirrors §6's authorization gap: single-resource
// GET/PATCH is deliberately not scoped the way LIST is).
r.get("/:id", validate({ params: v.idParamSchema }), c.getById);

r.patch(
  "/:id/status",
  requireRole(...REPORT_VERIFIERS),
  validate({ params: v.idParamSchema, body: v.updateStatusSchema }),
  c.updateStatus,
);

r.patch(
  "/:id/snap",
  validate({ params: v.idParamSchema, body: v.resolveSnapSchema }),
  c.resolveSnap,
);

export default r;

// Separate router for the ML scoring webhook — mounted at a different base
// path (see routes/index.js: "/internal/field-reports") so it never sits
// behind requireAuth above. The ML service has no end-user JWT to send —
// same reasoning and same guard as modules/alerts/alerts.routes.js's
// internalAlertsRouter.
export const internalFieldReportRouter = Router();
internalFieldReportRouter.post(
  "/:id/score",
  requireInternalAuth,
  validate({ params: v.idParamSchema, body: v.scoreReportSchema }),
  c.applyScore,
);