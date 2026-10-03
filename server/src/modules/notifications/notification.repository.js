import prisma from "../../config/database.js";

// Unlike Alert, Notification has no geometry column — every field here is
// a normal typed Prisma column, so this file uses the typed client
// throughout instead of $queryRaw.

// skipDuplicates relies on the unique `dedupe_hash` constraint in
// schema.prisma to make fan-out idempotent: re-ingesting the same alert
// (e.g. a retried webhook) will not create duplicate Notification rows,
// which is the "alert-fatigue control" the schema comment calls out.
export function createMany(rows) {
  return prisma.notification.createMany({ data: rows, skipDuplicates: true });
}

export function findQueued(limit) {
  return prisma.notification.findMany({
    where: { status: "queued" },
    take: limit,
    orderBy: { created_at: "asc" },
    include: {
      user: { select: { user_id: true, fcm_token: true, phone: true, preferred_language: true } },
    },
  });
}

export function markStatus(notification_id, status) {
  return prisma.notification.update({ where: { notification_id }, data: { status } });
}

// read_at requires the migration in
// prisma/migrations/20260911120000_alerts_notifications_followup —
// apply that before wiring PATCH /notifications/:id/read.
export function markRead(notification_id) {
  return prisma.notification.update({ where: { notification_id }, data: { read_at: new Date() } });
}

// The nested alert is what makes this feed readable: Notification itself
// has no type/severity, so without it the driver app can only render
// "notification #12, queued". Explicit select rather than `include: {alert:
// true}` because Alert.geom is Unsupported("geometry") — listing the
// columns keeps the payload to what the app uses and avoids sending a
// geometry blob to a phone that never draws it.
//
// alert.type/severity are the coarse routing bucket (AlertType has only
// blocked_road/high_risk/delay/district_cutoff), not a hazard description —
// same gap as alerts.repository.js and incidents.repository.js. Nested
// selects on the two FK relations (disruption, zone) pull in the real
// hazard type and a human-readable zone name so NotificationBell.tsx isn't
// stuck rendering "High risk predicted · zone 6050" for every single alert
// regardless of what actually happened.
const ALERT_SELECT = {
  alert_id: true,
  type: true,
  severity: true,
  disruption_id: true,
  disruption: { select: { type: true } },
  trip_id: true,
  zone_id: true,
  zone: { select: { name: true } },
  created_at: true,
};

export function listForUser(user_id, { skip, take }) {
  return prisma.notification.findMany({
    where: { user_id },
    orderBy: { created_at: "desc" },
    skip,
    take,
    select: {
      notification_id: true,
      alert_id: true,
      channel: true,
      status: true,
      read_at: true,
      created_at: true,
      alert: { select: ALERT_SELECT },
    },
  });
}

export function countForUser(user_id) {
  return prisma.notification.count({ where: { user_id } });
}

export function findOwned(notification_id, user_id) {
  return prisma.notification.findFirst({ where: { notification_id, user_id } });
}
