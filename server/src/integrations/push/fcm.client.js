import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";

// Lazily initialized so `firebase-admin` isn't required at import time —
// keeps the server bootable (and every other module testable) before a
// Firebase project/service account exists. Add "firebase-admin" to
// package.json dependencies before setting FCM_SERVICE_ACCOUNT_JSON.
let messaging = null;
let warned = false;

async function getMessaging() {
  if (messaging) return messaging;
  if (!env.FCM_SERVICE_ACCOUNT_JSON) {
    if (!warned) {
      logger.warn("FCM_SERVICE_ACCOUNT_JSON not set — push notifications disabled (ws + sms still work)");
      warned = true;
    }
    return null;
  }

  const admin = await import("firebase-admin");
  const credentials = JSON.parse(env.FCM_SERVICE_ACCOUNT_JSON);
  const app = admin.default.initializeApp({
    credential: admin.default.credential.cert(credentials),
  });
  messaging = admin.default.messaging(app);
  return messaging;
}

// Returns true/false rather than throwing — a failed push should downgrade
// the Notification row to "queued" for retry, not crash the dispatch loop.
export async function sendPush({ token, title, body, data = {} }) {
  const m = await getMessaging();
  if (!m || !token) return false;

  try {
    await m.send({
      token,
      notification: { title, body },
      data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])),
      android: { priority: "high" },
      apns: { headers: { "apns-priority": "10" } },
    });
    return true;
  } catch (err) {
    logger.error({ err }, "FCM send failed");
    return false;
  }
}
