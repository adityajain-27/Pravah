import * as service from "./situational-awareness.service.js";
import { ok } from "../../shared/utils/response.js";

export async function getSupplyGaps(req, res) {
  const rows = await service.getSupplyGaps(req.validatedQuery);
  res.json(ok(rows));
}

export async function getBottlenecks(req, res) {
  const rows = await service.getBottlenecks(req.validatedQuery);
  res.json(ok(rows));
}

// docs/SERVER_PLAN.md §8.11: connectivity and accessibility both need a
// nightly BullMQ job computing an N×N district-pair routing matrix / a
// per-district composite index, cached in Redis — "the endpoint reads the
// cache; it never computes this inside a request." Neither the worker
// infra nor Redis integration exists in this codebase yet (env.js defines
// REDIS_URL but nothing consumes it, and there's no ioredis/bullmq
// dependency). Left as explicit 501s rather than faked with a live,
// uncached pgRouting query that wouldn't match the architecture and would
// get slow as the network grows — same "flag the gap, don't fake it"
// treatment as the R2 upload endpoint in field-reports.
export async function getConnectivity(req, res) {
  res.status(501).json({
    ok: false,
    error: {
      code: "NOT_IMPLEMENTED",
      message: "Requires the nightly connectivity-matrix worker job + Redis cache (docs/SERVER_PLAN.md §8.11, §10) — not yet built.",
    },
  });
}

export async function getAccessibility(req, res) {
  res.status(501).json({
    ok: false,
    error: {
      code: "NOT_IMPLEMENTED",
      message: "Requires the nightly accessibility-index worker job + Redis cache (docs/SERVER_PLAN.md §8.11, §10) — not yet built.",
    },
  });
}
