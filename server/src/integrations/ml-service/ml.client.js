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
