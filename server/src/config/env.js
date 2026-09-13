import "dotenv/config";

const required = ["DATABASE_URL", "JWT_SECRET", "JWT_REFRESH_SECRET"];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
}

export const env = {
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: Number(process.env.PORT) || 8000,          // 8000, not 3000 — Next owns 3000

  DATABASE_URL: process.env.DATABASE_URL,

  JWT_SECRET: process.env.JWT_SECRET,
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
  ACCESS_TOKEN_TTL: process.env.ACCESS_TOKEN_TTL || "15m",
  REFRESH_TOKEN_TTL_DAYS: Number(process.env.REFRESH_TOKEN_TTL_DAYS) || 30,

  CORS_ORIGIN: (process.env.CORS_ORIGIN || "http://localhost:3000")
    .split(",").map((s) => s.trim()),

  REDIS_URL: process.env.REDIS_URL || "redis://localhost:6379",
  GPS_LOCATION_TTL_SECONDS: Number(process.env.GPS_LOCATION_TTL_SECONDS) || 120,
  OSRM_URL: process.env.OSRM_URL || "http://localhost:5000",
  ML_SERVICE_URL: process.env.ML_SERVICE_URL || "http://localhost:8001",

  R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
  R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
  R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
  R2_BUCKET: process.env.R2_BUCKET || "pravah-media",

  RATE_LIMIT_WINDOW_MS: Number(process.env.RATE_LIMIT_WINDOW_MS) || 60_000,
  RATE_LIMIT_MAX: Number(process.env.RATE_LIMIT_MAX) || 300,

  // Escape hatch for local dev: the auth limiter counts *attempts*, not
  // failures, so a stretch of 500s (dead DB tunnel, say) burns the same
  // 10-per-15-min identifier budget as real brute-forcing and locks you out
  // of your own login. Set DISABLE_RATE_LIMIT=true in .env to skip the
  // limiters entirely. Refuses to take effect when NODE_ENV=production —
  // this is a brute-force control on a government-facing system, and a
  // stray env var must not be able to switch it off in prod.
  DISABLE_RATE_LIMIT:
    process.env.DISABLE_RATE_LIMIT === "true" && process.env.NODE_ENV !== "production",

  // --- Alert system (field_intelligence -> server -> ws/push/sms) ---

  // Shared secret the FastAPI field_intelligence service must send as the
  // `x-internal-token` header on POST /api/v1/internal/alerts/ingest.
  // Not in `required` above on purpose: the server should still boot (and
  // every other module still work) if the ML side isn't wired up yet —
  // internal-auth.middleware.js just rejects ingest calls with a clear
  // 503 until this is set, instead of crashing the whole process.
  INTERNAL_SERVICE_TOKEN: process.env.INTERNAL_SERVICE_TOKEN || null,

  // Firebase Cloud Messaging — push channel. fcm.client.js no-ops (logs a
  // warning once) if this isn't set, so notification fan-out degrades to
  // ws + sms only rather than throwing.
  FCM_SERVICE_ACCOUNT_JSON: process.env.FCM_SERVICE_ACCOUNT_JSON || null,

  // SMS gateway — offline/critical fallback channel (README: "offline-first
  // + SMS fallback"). Generic REST gateway (MSG91-shaped); swap the fetch
  // call in sms.client.js if a different provider is used.
  SMS_API_KEY: process.env.SMS_API_KEY || null,
  SMS_API_URL: process.env.SMS_API_URL || null,
  SMS_SENDER_ID: process.env.SMS_SENDER_ID || "PRAVAH",

  // Brevo (Sendinblue) transactional email — OTP login + password-reset
  // codes. email.client.js no-ops (logs a warning once) if this isn't set;
  // the OTP is still logged server-side so local dev works without it.
  BREVO_API_KEY: process.env.BREVO_API_KEY || null,
  BREVO_SENDER_EMAIL: process.env.BREVO_SENDER_EMAIL || null,
  BREVO_SENDER_NAME: process.env.BREVO_SENDER_NAME || "PRAVAH",

  // How often the in-process dispatch worker drains queued notifications.
  // A simple setInterval poller is fine at hackathon/single-instance
  // scale; see dispatch.worker.js for the note on moving to a real queue
  // (BullMQ + REDIS_URL above) once there's more than one API instance.
  NOTIFICATION_DISPATCH_INTERVAL_MS: Number(process.env.NOTIFICATION_DISPATCH_INTERVAL_MS) || 5_000,

  // Radius (metres) used by geofence.js to find drivers whose active route
  // passes near a new critical/emergency alert, for proactive reroute pings.
  ALERT_PROXIMITY_RADIUS_M: Number(process.env.ALERT_PROXIMITY_RADIUS_M) || 5_000,

  // --- SACHET (NDMA CAP disaster alert portal) ---
  //
  // Public, no-auth endpoints (RSS -> CAP XML -> Polygon XML) — confirmed
  // working against the Kerala and Himachal Pradesh feeds. No API key
  // exists for this integration; SACHET_BASE_URL is only overridable for
  // testing against a mock server.
  SACHET_BASE_URL: process.env.SACHET_BASE_URL || "https://sachet.ndma.gov.in",

  // Comma-separated list of SACHET RSS state slugs to poll, e.g.
  // "kerala,himachal,assam". Slugs are NOT guessable from state names —
  // confirm each one against https://sachet.ndma.gov.in/CapFeed before
  // adding it here. Empty by default so the poller no-ops (and logs a
  // warning once) until NER states relevant to this project are confirmed
  // and added.
  SACHET_STATES: (process.env.SACHET_STATES || "")
    .split(",").map((s) => s.trim()).filter(Boolean),

  // How often government-alert.poller.js re-polls every configured state.
  // NDMA's integration guide doesn't publish a rate limit, so this starts
  // conservative; tighten only after confirming with NDMA / the backend
  // engineer that faster polling is acceptable.
  SACHET_POLL_INTERVAL_MS: Number(process.env.SACHET_POLL_INTERVAL_MS) || 5 * 60_000,

  // --- IMD (India Meteorological Department) ---
  // IMD documents the district rainfall and warning APIs at
  // https://mausam.imd.gov.in/responsive/apis.php. Deployments that have an
  // IMD-issued key or whitelisted URL can supply it here; public endpoints
  // work with the defaults when they are available.
  IMD_ENABLED: process.env.IMD_ENABLED === "true",
  IMD_BASE_URL: process.env.IMD_BASE_URL || "https://mausam.imd.gov.in/api",
  IMD_RAINFALL_PATH: process.env.IMD_RAINFALL_PATH || "districtwise_rainfall_api.php",
  IMD_WARNINGS_PATH: process.env.IMD_WARNINGS_PATH || "warnings_district_api.php",
  IMD_API_KEY: process.env.IMD_API_KEY || null,
  IMD_API_KEY_HEADER: process.env.IMD_API_KEY_HEADER || "x-api-key",
  IMD_POLL_INTERVAL_MS: Number(process.env.IMD_POLL_INTERVAL_MS) || 10 * 60_000,
};

export const isProd = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";
