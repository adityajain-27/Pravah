import { env } from "../config/env.js";
import { AppError } from "../shared/errors/app.error.js";

// Guards service-to-service routes (currently just the ML ingest webhook)
// that field_intelligence calls directly — no end-user JWT exists for
// that call, so requireAuth doesn't apply. A single shared secret is
// enough for a hackathon-scale single ML service; if a second internal
// caller shows up, switch this to per-caller tokens.
export function requireInternalAuth(req, res, next) {
  if (!env.INTERNAL_SERVICE_TOKEN) {
    // Fail loud but not with a generic 401 — this is a deploy/config
    // problem (the token was never set), not a bad caller.
    return next(AppError.unavailable("INTERNAL_SERVICE_TOKEN is not configured on this server"));
  }

  const provided = req.headers["x-internal-token"];
  if (!provided || provided !== env.INTERNAL_SERVICE_TOKEN) {
    return next(AppError.unauthorized("Invalid or missing internal service token"));
  }

  return next();
}
