// Registers this browser for PRAVAH push alerts (server/.../fcm.client.js
// side: notification.service.js -> fcm.client.js#sendPush, keyed off
// User.fcm_token). Self-contained on purpose — call
// registerForWebPush() once, right after login/session bootstrap lands
// (wherever that ends up living in the dashboard shell), with the fresh
// access token and user id. Same pattern as
// client/mobile/src/services/pushNotifications.ts.
"use client";

import { getMessaging, getToken, onMessage, isSupported } from "firebase/messaging";
import { firebaseApp } from "./firebase";
import { API_BASE_URL } from "./config";

export type RegisterWebPushResult =
  | { ok: true; token: string }
  | { ok: false; reason: "unsupported" | "permission-denied" | "patch-failed" };

export async function registerForWebPush(
  accessToken: string,
  userId: string,
): Promise<RegisterWebPushResult> {
  if (!(await isSupported())) {
    return { ok: false, reason: "unsupported" };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return { ok: false, reason: "permission-denied" };
  }

  const registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
  const messaging = getMessaging(firebaseApp);

  const token = await getToken(messaging, {
    vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
    serviceWorkerRegistration: registration,
  });

  const res = await fetch(`${API_BASE_URL}/users/${userId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ fcm_token: token }),
  });

  if (!res.ok) {
    return { ok: false, reason: "patch-failed" };
  }

  return { ok: true, token };
}

/** Foreground messages (tab open + focused) — the sw.js background handler only fires when it isn't. */
export async function onForegroundPush(callback: (title: string, body: string) => void) {
  if (!(await isSupported())) return () => {};
  const messaging = getMessaging(firebaseApp);
  return onMessage(messaging, (payload) => {
    callback(payload.notification?.title || "PRAVAH Alert", payload.notification?.body || "");
  });
}
