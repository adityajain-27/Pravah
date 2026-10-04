import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";

// Express -> router/ (the FastAPI service), NOT Express -> OSRM directly.
// docs/PLAN_RECONCILIATION.md §0.1: this was an open contradiction in the
// plan docs, resolved in conversation — risk annotation and the truck
// profile stay in one place (router/). env.OSRM_URL actually points at
// router/'s deployed URL (router.pravah-ner.tech per server/.env), despite
// the variable's name still saying "OSRM" — direct-OSRM was the original
// plan, router/ is what actually got built and deployed.
//
// Circuit breaker: docs/SERVER_PLAN.md §8.6 — without one, a router/ box
// that's up-but-hanging makes every route request wait out the full
// timeout before falling through to pgRouting, and the demo feels broken
// even though the eventual answer is correct.
const FAILURE_THRESHOLD = 5;
const BREAKER_OPEN_MS = 30_000;
// 2s was too tight for the deployed router/: a real NER route
// (Guwahati->Jorhat, ~300km) comes back in 2.3-3.0s because
// annotations=true makes the payload ~300KB, so *every* request aborted
// and every trip got created with no route, no distance and no ETA — and
// after five of them the breaker latched open for 30s. 8s leaves headroom
// over the observed worst case while still failing fast enough to fall
// through to pgRouting inside one request.
const REQUEST_TIMEOUT_MS = 8_000;

let consecutiveFailures = 0;
let breakerOpenUntil = 0;

function recordFailure() {
  consecutiveFailures += 1;
  if (consecutiveFailures >= FAILURE_THRESHOLD) {
    breakerOpenUntil = Date.now() + BREAKER_OPEN_MS;
    logger.warn(`router/ circuit breaker OPEN for ${BREAKER_OPEN_MS}ms after ${consecutiveFailures} consecutive failures`);
  }
}

function recordSuccess() {
  consecutiveFailures = 0;
  breakerOpenUntil = 0;
}

export function getRouterBaseUrl() {
  return (env.OSRM_URL || "http://localhost:5000")
    .replace(/\/route\/?$/, "")
    .replace(/\/+$/, "");
}

// GET /route on router/ (router/api/routes/route.py) — proxies OSRM
// /route/v1/driving and returns the same shape plus a risk_summary per
// route. `coordinates` is "lon1,lat1;lon2,lat2" — lon first, matching
// OSRM's own convention (and this codebase's rule everywhere else:
// field-report.validation.js, shipment.validation.js).
export async function route({ origin, destination, alternatives = false }) {
  if (Date.now() < breakerOpenUntil) {
    throw new Error("router/ circuit breaker open — skipping straight to pgRouting");
  }

  const coordinates = `${origin.lng},${origin.lat};${destination.lng},${destination.lat}`;
  const url = `${getRouterBaseUrl()}/route?coordinates=${encodeURIComponent(coordinates)}&overview=full&geometries=geojson&annotations=true&alternatives=${alternatives}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`router/ responded ${res.status}`);
    const data = await res.json();
    recordSuccess();
    return data;
  } catch (err) {
    recordFailure();
    throw err;
  }
}

const WEBHOOK_TIMEOUT_MS = 65_000;

/**
 * Send webhook to OSRM / router service containing all segments where speed coefficient != 1.
 * OSRM receives it, writes segment_weights.csv, runs customize, and sends an OK response.
 */
export async function sendDisruptionWebhook({ disruption_id, segments }) {
  const baseUrl = getRouterBaseUrl();
  const webhookUrl = env.OSRM_WEBHOOK_URL || `${baseUrl}/webhook/segments`;
  logger.info({ webhookUrl, disruption_id, segmentCount: segments?.length }, "Sending speed updates webhook to OSRM router");

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ disruption_id, segments }),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      logger.warn({ status: res.status, errText }, "OSRM webhook returned non-200");
      return { ok: false, status: res.status, error: errText || `HTTP ${res.status}` };
    }

    const data = await res.json();
    logger.info({ data }, "OSRM webhook acknowledged successfully");
    return { ok: true, data };
  } catch (err) {
    logger.warn({ err: err.message, webhookUrl }, "OSRM webhook request failed");
    return { ok: false, error: err.message };
  }
}
