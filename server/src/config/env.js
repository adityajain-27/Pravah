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
  OSRM_URL: process.env.OSRM_URL || "http://localhost:5000",
  ML_SERVICE_URL: process.env.ML_SERVICE_URL || "http://localhost:8001",

  R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
  R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
  R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
  R2_BUCKET: process.env.R2_BUCKET || "pravah-media",

  RATE_LIMIT_WINDOW_MS: Number(process.env.RATE_LIMIT_WINDOW_MS) || 60_000,
  RATE_LIMIT_MAX: Number(process.env.RATE_LIMIT_MAX) || 300,
};

export const isProd = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";