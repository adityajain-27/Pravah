import * as repo from "./notification.repository.js";
import { emitToUser } from "../../integrations/websocket/ws.emitter.js";
import { sendPush } from "../../integrations/push/fcm.client.js";
import { sendSms, buildAlertSmsBody } from "../../integrations/sms/sms.client.js";
import { logger } from "../../config/logger.js";
import { env } from "../../config/env.js";

// Drains up to `limit` queued Notification rows and attempts delivery on
// each one's channel. Called two ways:
//   1. immediately after fan-out (notification.service.js#fanOutForAlert)
//   2. on a timer (startDispatchLoop, below), as a catch-all for anything
//      the immediate pass missed or that failed transiently
//
// NOTE (flagged, not implemented here): this is a plain setInterval
// poller against a single Postgres table — fine at hackathon/single-
// instance scale. With more than one API process this would double-send
// (two workers picking up the same row) and needs a real queue (BullMQ +
// REDIS_URL, already in env.js) with row-level locking or a claimed_by
// column. Same caveat as the Socket.IO Redis-adapter note in ws.server.js.
export async function dispatchQueued(limit = 50) {
  const queued = await repo.findQueued(limit);
  if (queued.length === 0) return { attempted: 0, sent: 0 };

  let sent = 0;
  for (const n of queued) {
    const delivered = await deliverOne(n);
    if (delivered) sent += 1;
  }
  return { attempted: queued.length, sent };
}

async function deliverOne(notification) {
  try {
    let ok = false;
    if (notification.channel === "ws") {
      ok = emitToUser(notification.user_id, "notification:new", {
        notification_id: notification.notification_id,
        alert_id: notification.alert_id,
      });
    } else if (notification.channel === "push") {
      ok = await sendPush({
        token: notification.user?.fcm_token,
        title: "PRAVAH Alert",
        body: "A new disruption alert affects your route or district.",
        data: { alert_id: String(notification.alert_id ?? "") },
      });
    } else if (notification.channel === "sms") {
      ok = await sendSms({
        to: notification.user?.phone,
        message: buildAlertSmsBody({
          title: "Disruption alert",
          severity: "alert",
        }),
      });
    }

    // "delivered" isn't distinguishable from "sent" for ws/push/sms without
    // provider delivery receipts (FCM/SMS gateway webhooks) — that's a
    // follow-up wiring job, not a schema gap. For now: ok -> sent,
    // otherwise leave it "queued" so the next poller tick retries.
    await repo.markStatus(notification.notification_id, ok ? "sent" : "queued");
    return ok;
  } catch (err) {
    logger.error({ err, notification_id: notification.notification_id }, "notification dispatch failed");
    return false;
  }
}

let timer = null;

export function startDispatchLoop() {
  if (timer) return;
  timer = setInterval(() => {
    dispatchQueued().catch((err) => logger.error({ err }, "dispatch loop tick failed"));
  }, env.NOTIFICATION_DISPATCH_INTERVAL_MS);
  logger.info(`Notification dispatch loop started (every ${env.NOTIFICATION_DISPATCH_INTERVAL_MS}ms)`);
}

export function stopDispatchLoop() {
  if (timer) clearInterval(timer);
  timer = null;
}
