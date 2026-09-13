import { apiClient } from './api';

// ── Types matching the real endpoints ───────────────────────────
// A driver's alert feed is two tables joined server-side:
//   notifications — the per-user delivery row (read_at, channel, language)
//   alerts        — the event itself (type, severity, disruption_id)
// The old version of this file invented `title`/`body`/`acknowledged`
// fields; none of those columns exist. Alert has no text at all (see
// schema.prisma::Alert), so the human-readable line is composed here from
// type + severity rather than read from a column that isn't there.

export type AlertType = 'blocked_road' | 'high_risk' | 'delay' | 'district_cutoff';
export type AlertSeverity = 'info' | 'warning' | 'critical' | 'emergency';
export type NotificationChannel = 'ws' | 'push' | 'sms';

export interface Alert {
  alert_id: number;
  type: AlertType;
  severity: AlertSeverity;
  disruption_id: number | null;
  trip_id: number | null;
  zone_id: number | null;
  created_at: string;
}

/** One row of the driver's own feed: the notification plus its alert. */
export interface DriverAlert {
  notification_id: number;
  alert_id: number | null;
  channel: NotificationChannel;
  /** null until the driver opens it — this is what "acknowledged" means here. */
  read_at: string | null;
  created_at: string;
  alert: Alert | null;
}

// ── GET /notifications/me ──────────────────────────────────────
// There is no GET /alerts/mine — the old code called it, got a 400 (the
// path fell through to GET /alerts/:id and "mine" failed uuid/int
// validation), and silently returned three hardcoded alerts about
// landslides on NH-27. /notifications/me is the real per-driver feed
// (notification.routes.js), scoped to the caller server-side.
//
// Errors propagate: an empty feed and a broken connection have to look
// different on screen.
export async function getMyAlerts(): Promise<DriverAlert[]> {
  const { data } = await apiClient.get('/notifications/me', { params: { limit: 50 } });
  const items = data?.data ?? [];
  return Array.isArray(items) ? items : [];
}

// ── GET /alerts ────────────────────────────────────────────────
// The district-wide feed, for when the driver has no personal
// notifications yet. Every authenticated role may read it
// (alerts.routes.js), drivers included.
export async function listAlerts(limit = 50): Promise<Alert[]> {
  const { data } = await apiClient.get('/alerts', { params: { limit } });
  const items = data?.data ?? [];
  return Array.isArray(items) ? items : [];
}

// ── PATCH /notifications/:id/read ──────────────────────────────
// Was PATCH /alerts/:id/ack, which doesn't exist, wrapped in an empty
// catch — so "Acknowledge" ticked the UI and persisted nothing. Keyed by
// notification_id, not alert_id: the read receipt belongs to this driver's
// delivery row, not to the shared alert.
export async function acknowledgeAlert(notificationId: number): Promise<void> {
  await apiClient.patch(`/notifications/${notificationId}/read`);
}

// ── Display helpers ────────────────────────────────────────────
// Alert carries no title/body column, so the label comes from the enum.

const TYPE_LABEL: Record<AlertType, string> = {
  blocked_road: 'Road blocked',
  high_risk: 'High-risk stretch',
  delay: 'Delay expected',
  district_cutoff: 'District cut off',
};

export function alertTitle(alert: Alert | null): string {
  if (!alert) return 'Alert';
  return TYPE_LABEL[alert.type] ?? alert.type.replace(/_/g, ' ');
}

export function alertBody(alert: Alert | null): string {
  if (!alert) return '';
  const parts: string[] = [];
  if (alert.disruption_id) parts.push(`Disruption #${alert.disruption_id}`);
  if (alert.trip_id) parts.push(`affects your trip TR-${alert.trip_id}`);
  return parts.length ? parts.join(' — ') : `Severity: ${alert.severity}`;
}
