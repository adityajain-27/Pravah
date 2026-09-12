// The CAP parser and alert fan-out predate this module and are kept behind
// this small adapter so scheduled jobs have one ingestion entry point. The
// adapter preserves the existing alert API while new callers stay within the
// data_ingestion boundary.
import { pollState } from "../integrations/government/government.client.js";
import { ingestGovernmentAlert } from "../modules/alerts/alerts.service.js";
import { logger } from "../config/logger.js";

export async function ingestSachetState(state) {
  const alerts = await pollState(state);
  let created = 0;
  for (const alert of alerts) {
    try {
      const result = await ingestGovernmentAlert(alert);
      if (!result.skipped && !result.deduped) created += 1;
    } catch (error) {
      logger.error({ err: error, identifier: alert.identifier }, "SACHET alert ingestion failed");
    }
  }
  return { fetched: alerts.length, created };
}
