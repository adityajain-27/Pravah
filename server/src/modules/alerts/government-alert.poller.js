import { pollState } from "../../integrations/government/government.client.js";
import { ingestGovernmentAlert } from "./alerts.service.js";
import { logger } from "../../config/logger.js";
import { env } from "../../config/env.js";

// Mirrors dispatch.worker.js's shape (findQueued -> process each -> repeat
// on setInterval), applied to a pull-based source instead of a DB queue:
// SACHET has no webhook, so this is what stands in for "new alert
// arrived" for that source. Same single-instance caveat as dispatch.worker.js
// — with >1 API process every instance polls independently and
// ingestGovernmentAlert()'s findDisruptionBySourceRef de-dupe keeps that
// from creating duplicate Disruption rows, but it does mean SACHET gets
// polled N times as often as intended. Move to a single scheduled job
// (e.g. a cron-triggered script, or BullMQ repeatable job on REDIS_URL)
// before running more than one instance.
export async function pollAllStates() {
  if (env.SACHET_STATES.length === 0) {
    logger.warn("SACHET_STATES is empty — government-alert poller has nothing to poll. Confirm state slugs via https://sachet.ndma.gov.in/CapFeed and set SACHET_STATES.");
    return { polled: 0, ingested: 0 };
  }

  let ingested = 0;
  for (const state of env.SACHET_STATES) {
    try {
      const alerts = await pollState(state);
      for (const capAlert of alerts) {
        try {
          const result = await ingestGovernmentAlert(capAlert);
          if (!result.skipped && !result.deduped) ingested += 1;
        } catch (err) {
          logger.error({ err, identifier: capAlert.identifier }, `SACHET ingest failed for alert in ${state}`);
        }
      }
    } catch (err) {
      logger.error({ err, state }, "SACHET poll failed for state");
    }
  }

  return { polled: env.SACHET_STATES.length, ingested };
}

let timer = null;

export function startGovernmentAlertPoller() {
  if (timer) return;
  timer = setInterval(() => {
    pollAllStates().catch((err) => logger.error({ err }, "SACHET poll loop tick failed"));
  }, env.SACHET_POLL_INTERVAL_MS);
  logger.info(`SACHET alert poller started (every ${env.SACHET_POLL_INTERVAL_MS}ms, states=${env.SACHET_STATES.join(",") || "none"})`);
}

export function stopGovernmentAlertPoller() {
  if (timer) clearInterval(timer);
  timer = null;
}
