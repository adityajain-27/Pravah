import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { AppError } from "../../shared/errors/app.error.js";

// Node -> field_intelligence (FastAPI). This is the OPPOSITE direction
// from the alert pipeline: alerts flow field_intelligence -> Node via
// POST /api/v1/internal/alerts/ingest (see modules/alerts). This client
// is for anything Node needs to ask the ML service, e.g. re-checking a
// disruption's current confidence score. Not wired into any route yet —
// added so the module exists rather than an empty stub; extend as
// specific ML-service calls are needed.

async function request(path, { method = "GET", body } = {}) {
  const res = await fetch(`${env.ML_SERVICE_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    logger.error(`ML service ${method} ${path} -> ${res.status}: ${text}`);
    throw AppError.upstream(`ML service request failed (${res.status})`);
  }

  return res.json();
}

export function checkMlServiceHealth() {
  return request("/health").catch(() => ({ status: "unreachable" }));
}

export function getIncident(incident_id) {
  return request(`/api/v1/incidents/${incident_id}`);
}

export function processFieldReport(payload) {
  return request("/frp/reports", {
    method: "POST",
    body: payload,
  });
}

// docs/SERVER_PLAN.md §8.9's batch scoring contract. Unlike request()
// above, this NEVER throws into the caller's request path — predictions
// is a batch/background job (prediction.service.js#refreshScores), and a
// down ML service should leave yesterday's risk_scores standing, not break
// anything reading them. A generous timeout is fine; this isn't on a
// driver's live route-request path.
export async function batchRisk(segmentIds, horizon) {
  try {
    const res = await fetch(`${env.ML_SERVICE_URL}/risk/landslide/batch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ segment_ids: segmentIds, horizon }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`ML ${res.status}`);
    return await res.json();
  } catch (err) {
    logger.warn({ err }, "ML batch scoring failed — keeping previous risk_scores");
    return null;
  }
}
