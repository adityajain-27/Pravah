import { z } from "zod";

// Matches the Prisma enums in schema.prisma (AlertType / AlertSeverity) —
// keep in sync if the schema enum ever changes.
export const ALERT_TYPES = ["blocked_road", "high_risk", "delay", "district_cutoff"];
export const ALERT_SEVERITIES = ["info", "warning", "critical", "emergency"];

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  severity: z.string().optional(),
  type: z.string().optional(),
  source: z.enum(["sachet", "model", "all"]).optional().default("sachet"),
});

// Payload posted by field_intelligence's node_backend_client.py (not yet
// written — see event_publisher.py). Field names mirror
// EventPublisher.publish_event()'s kwargs exactly; if that signature
// changes on the Python side, update this schema and
// alerts.service.js#mapMlSeverity/#mapMlIncidentType to match.
export const ingestAlertSchema = z.object({
  event_type: z.string(),
  incident_id: z.string(),
  incident_type: z.string(),          // Python IncidentType enum value, e.g. "ROAD_BLOCKAGE"
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  road_id: z.string().nullable().optional(),
  road_name: z.string().nullable().optional(),
  district: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  severity: z.string(),               // Python SeverityLevel, e.g. "HIGH"
  accessibility_status: z.string(),
  confidence: z.coerce.number().min(0).max(1),
  status: z.string(),
  payload: z
    .object({
      alert_id: z.string().optional(),   // Python's own ALT-xxxx id, kept for cross-referencing in logs
      alert_level: z.string().optional(), // Python AlertLevel, e.g. "HIGH_ALERT" — the real severity source
      title: z.string().optional(),
    })
    .passthrough()
    .optional(),
});
