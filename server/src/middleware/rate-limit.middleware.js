import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { env } from "../config/env.js";
import { AppError } from "../shared/errors/app.error.js";

const base = {
  standardHeaders: "draft-8",   // RateLimit: limit=..., remaining=..., reset=...
  legacyHeaders: false,
  handler: (req, res, next) => next(AppError.tooMany()),  // route through our error shape
  // Honoured by every limiter below, so DISABLE_RATE_LIMIT covers the global
  // one too. `skip` runs per-request rather than at boot, which is what
  // makes a plain nodemon restart enough to pick the flag up.
  skip: () => env.DISABLE_RATE_LIMIT,
};

// Global: coarse. Catches a runaway client, not much else.
export const globalRateLimit = rateLimit({
  ...base,
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  // Spread order means this replaces base's `skip` rather than adding to it,
  // so the disable flag has to be repeated here.
  skip: (req) => env.DISABLE_RATE_LIMIT || req.path.startsWith("/health"),
});

// Login/OTP need two independent limiters, not one:
//   - per-IP catches high-volume abuse from one source
//   - per-identifier catches focused brute-forcing of one account, and stays
//     lenient enough that a shared-NAT office isn't locked out together
// Keying on identifier ALONE lets an attacker rotate through many accounts,
// each getting its own untouched budget — unlimited total request volume.
const perIp = (windowMs, limit) => rateLimit({ ...base, windowMs, limit });

const perIdentifier = (windowMs, limit) =>
  rateLimit({
    ...base,
    windowMs,
    limit,
    // ipKeyGenerator normalizes IPv6 addresses to their /64 block so a
    // client can't dodge the fallback key by cycling addresses within one
    // subnet — express-rate-limit v8 requires this instead of raw req.ip.
    keyGenerator: (req) =>
      req.body?.identifier ? req.body.identifier.toString().toLowerCase() : ipKeyGenerator(req.ip),
  });

export const authRateLimit = [perIp(15 * 60_000, 30), perIdentifier(15 * 60_000, 10)];

// OTP request: tighter still. Each one may cost real SMS money.
export const otpRateLimit = [perIp(60 * 60_000, 20), perIdentifier(60 * 60_000, 5)];
