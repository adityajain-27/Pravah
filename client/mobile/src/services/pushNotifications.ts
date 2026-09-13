// Registers this device for PRAVAH push alerts (server/.../fcm.client.js
// side: notification.service.js -> fcm.client.js#sendPush, keyed off
// User.fcm_token). Self-contained on purpose — call
// registerForPushNotifications() once, right after login succeeds
// (wherever that ends up living), with the fresh access token and user id.
//
// Uses getDevicePushTokenAsync(), NOT getExpoPushTokenAsync() — the backend
// calls firebase-admin's messaging().send({ token }) directly with a raw
// FCM registration token, not an Expo push token (ExponentPushToken[...]),
// which only works through Expo's own push relay.
//
// Android only for now: getDevicePushTokenAsync() on iOS returns an APNs
// token, not an FCM one — bridging that needs Firebase's iOS SDK / extra
// native config that isn't set up yet. iOS is a follow-up.
//
// Requires a native build (EAS dev build or `expo prebuild`) — Expo Go
// dropped push notification support in SDK 53+.

import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

// EXPO_PUBLIC_API_URL is the name every other service reads (api.ts,
// socket.ts) and the one that's actually set in .env — this file used to
// read EXPO_PUBLIC_API_BASE_URL, which is defined nowhere, so pointing the
// app at a local server moved every request except FCM registration.
const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "") ||
  "https://api.pravah-ner.tech/api/v1";

export type RegisterPushResult =
  | { ok: true; token: string }
  | { ok: false; reason: "not-a-device" | "unsupported-platform" | "permission-denied" | "patch-failed" };

export async function registerForPushNotifications(
  accessToken: string,
  userId: string,
): Promise<RegisterPushResult> {
  if (Platform.OS !== "android") {
    return { ok: false, reason: "unsupported-platform" };
  }
  if (!Device.isDevice) {
    return { ok: false, reason: "not-a-device" };
  }

  await Notifications.setNotificationChannelAsync("default", {
    name: "default",
    importance: Notifications.AndroidImportance.HIGH,
  });

  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== "granted") {
    return { ok: false, reason: "permission-denied" };
  }

  const { data: token } = await Notifications.getDevicePushTokenAsync();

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
