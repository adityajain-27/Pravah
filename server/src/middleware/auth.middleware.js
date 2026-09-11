import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { AppError } from "../shared/errors/app.error.js";

export function requireAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) return next(AppError.unauthorized("Bearer token required"));

  try {
    const p = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"], issuer: "pravah" });
    req.user = { id: p.sub, role: p.role, districtId: p.district_id ?? null };
    return next();
  } catch (err) {
    const expired = err.name === "TokenExpiredError";
    return next(new AppError(401, expired ? "TOKEN_EXPIRED" : "TOKEN_INVALID", err.message));
  }
}

// Same, but doesn't fail when absent — for endpoints that show more to a logged-in user
export function optionalAuth(req, res, next) {
  if (!req.headers.authorization) return next();
  return requireAuth(req, res, next);
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return next(AppError.unauthorized());
  if (!roles.includes(req.user.role)) {
    return next(AppError.forbidden(`Requires role: ${roles.join(" | ")}`));
  }
  return next();
};

// District scoping — a district_officer sees only their district.
// req.scope.districtId = null for state-wide roles, else their district.
export function districtScope(req, res, next) {
  const STATEWIDE = ["admin", "state_officer"];
  req.scope = { districtId: STATEWIDE.includes(req.user.role) ? null : req.user.districtId };
  next();
}
