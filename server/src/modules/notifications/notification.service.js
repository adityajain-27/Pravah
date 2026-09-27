import crypto from "node:crypto";
import prisma from "../../config/database.js";
import * as repo from "./notification.repository.js";
import {
  findTripDriver,
  findStaffForZone,
  findDriversNearPoint,
  uniqueIds,
} from "../../shared/utils/geofence.js";
import { logger } from "../../config/logger.js";
import { AppError } from "../../shared/errors/app.error.js";

// dedupe_hash is a `@unique` column on Notification — this is what makes
// createMany({ skipDuplicates: true }) actually prevent double-notifying
// the same user on the same channel for the same alert (the "alert-fatigue
// control" called out in schema.prisma).
function dedupeHash(alert_id, user_id, channel) {
  return crypto.createHash("sha256").update(`${alert_id}:${user_id}:${channel}`).digest("hex");
}

// ws is always attempted (cheapest, degrades gracefully if the user isn't
// connected — see ws.emitter.js#safeEmit). push is added whenever the user
// has an fcm_token. sms is reserved for critical/emergency only — it costs
// real money per the README's "SMS fallback" framing, so it shouldn't fire
// for routine info/warning alerts.
function channelsForSeverity(severity) {
  const channels = ["ws", "push"];
  if (severity === "critical" || severity === "emergency") channels.push("sms");
  return channels;
}

// alert must include: alert_id, severity, zone_id, trip_id, lat, lng
// (lat/lng — not the GeoJSON `geom` column — see alerts.service.js#ingestMlEvent,
// which already has the raw coordinates before the geom column round-trips
// through ST_AsGeoJSON).
export async function fanOutForAlert(alert) {
  const isSevere = alert.severity === "critical" || alert.severity === "emergency";

  const [tripDriverIds, staffIds, nearbyDriverIds] = await Promise.all([
    findTripDriver(alert.trip_id),
    alert.zone_id != null ? findStaffForZone(alert.zone_id) : [],
    isSevere ? findDriversNearPoint(alert.lat, alert.lng) : [],
  ]);

  const targetUserIds = uniqueIds(tripDriverIds, staffIds, nearbyDriverIds);
  if (targetUserIds.length === 0) {
    logger.info(`Alert ${alert.alert_id} has no resolvable targets — nothing to notify`);
    return { notified: 0 };
  }

  const users = await prisma.user.findMany({
    where: { user_id: { in: targetUserIds } },
    select: { user_id: true, fcm_token: true, phone: true, preferred_language: true },
  });

  const channels = channelsForSeverity(alert.severity);
  const rows = [];
  for (const user of users) {
    for (const channel of channels) {
      if (channel === "push" && !user.fcm_token) continue;
      if (channel === "sms" && !user.phone) continue;
      rows.push({
        alert_id: alert.alert_id,
        user_id: user.user_id,
        channel,
        language: user.preferred_language,
        status: "queued",
        dedupe_hash: dedupeHash(alert.alert_id, user.user_id, channel),
      });
    }
  }

  if (rows.length === 0) return { notified: 0 };

  const result = await repo.createMany(rows);

  // Kick an immediate dispatch pass instead of waiting for the next poller
  // tick (env.NOTIFICATION_DISPATCH_INTERVAL_MS). Imported lazily to avoid
  // a module-load cycle with dispatch.worker.js (which doesn't import this
  // file, but keeps the dependency direction obviously one-way).
  const { dispatchQueued } = await import("./dispatch.worker.js");
  dispatchQueued().catch((err) => logger.error({ err }, "immediate dispatch pass failed"));

  return { notified: result.count };
}

// Flattens the nested disruption/zone selects from
// notification.repository.js#ALERT_SELECT into disruption_type/zone_name,
// matching the flat shape /alerts and /disruptions already return (see
// alerts.repository.js, incidents.repository.js) — one consistent field
// name across every endpoint instead of a nested shape here and a flat one
// everywhere else.
function presentRow(row) {
  if (!row.alert) return row;
  const { disruption, zone, ...alert } = row.alert;
  return {
    ...row,
    alert: {
      ...alert,
      disruption_type: disruption?.type ?? null,
      zone_name: zone?.name ?? null,
    },
  };
}

export async function listMyNotifications(user_id, { page, limit }) {
  const skip = (page - 1) * limit;
  const [rows, total] = await Promise.all([
    repo.listForUser(user_id, { skip, take: limit }),
    repo.countForUser(user_id),
  ]);
  return { rows: rows.map(presentRow), page, limit, total };
}

export async function markNotificationRead(notification_id, user_id) {
  const owned = await repo.findOwned(notification_id, user_id);
  if (!owned) throw AppError.notFound("Notification not found");
  return repo.markRead(notification_id);
}
