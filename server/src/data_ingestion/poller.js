import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { ingestImd } from "./imd.service.js";

let timer = null;

export function startImdPoller() {
  if (!env.IMD_ENABLED || timer) return;
  timer = setInterval(() => {
    ingestImd().catch((err) => logger.error({ err }, "IMD poll tick failed"));
  }, env.IMD_POLL_INTERVAL_MS);
  logger.info(`IMD poller started (every ${env.IMD_POLL_INTERVAL_MS}ms)`);
}

export function stopImdPoller() {
  if (timer) clearInterval(timer);
  timer = null;
}
