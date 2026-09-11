import express from "express";
import helmet from "helmet";
import cors from "cors";

import { env } from "./config/env.js";
import prisma from "./config/database.js";
import { globalRateLimit } from "./middleware/rate-limit.middleware.js";
import { notFoundHandler, errorHandler } from "./middleware/error.middleware.js";
import apiRouter from "./routes/index.js";
import { pingRedis } from "./integrations/redis/redis.client.js";

const app = express();

// --- app-level settings (must be before middleware) ---
app.disable("x-powered-by");
app.set("trust proxy", 1);   // single-hop for now (local dev); revisit for Cloudflare+nginx in prod
app.set("json replacer", (k, v) => (typeof v === "bigint" ? v.toString() : v)); // BigInt -> string

// --- global middleware ---
app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(globalRateLimit);

// --- health checks (before auth; must never 500 the load balancer) ---
app.get("/health", (req, res) => res.json({ status: "ok", uptime: process.uptime() }));
app.get("/health/deep", async (req, res) => {
  const checks = { db: false, redis: false };
  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.db = true;
  } catch {}
  checks.redis = await pingRedis();
  const healthy = Object.values(checks).every(Boolean);
  res.status(healthy ? 200 : 503).json({ status: healthy ? "ok" : "degraded", checks });
});

// --- the API ---
app.use("/api/v1", apiRouter);

// --- terminal handlers, always last, in this order ---
app.use(notFoundHandler);   // bare app.use — "*" throws at startup in Express 5
app.use(errorHandler);      // 4-arg signature

export default app;
