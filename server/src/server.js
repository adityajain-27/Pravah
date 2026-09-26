import http from "node:http";
import app from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { initWebsocket } from "./integrations/websocket/ws.server.js";
import { connectRedis, disconnectRedis } from "./integrations/redis/redis.client.js";
import { startDispatchLoop, stopDispatchLoop } from "./modules/notifications/dispatch.worker.js";
import { startGovernmentAlertPoller, stopGovernmentAlertPoller } from "./modules/alerts/government-alert.poller.js";
import { startImdPoller, stopImdPoller } from "./data_ingestion/poller.js";
import { stopAllSimulations } from "./modules/simulation/simulation.engine.js";

const server = http.createServer(app);

async function start() {
  await connectDatabase();
  await connectRedis();
  initWebsocket(server);
  startDispatchLoop();
  startGovernmentAlertPoller();
  startImdPoller();
  server.listen(env.PORT, () => logger.info(`API listening on :${env.PORT} [${env.NODE_ENV}]`));
}

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received — draining`);
  stopDispatchLoop();
  stopGovernmentAlertPoller();
  stopImdPoller();
  stopAllSimulations();
  server.close(async () => {
    await disconnectDatabase();
    await disconnectRedis();
    process.exit(0);
  });
  setTimeout(() => { logger.error("drain timed out, forcing exit"); process.exit(1); }, 10_000);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (r) => { logger.error({ err: r }, "unhandledRejection"); });

start().catch((err) => { logger.error({ err }, "boot failed"); process.exit(1); });
