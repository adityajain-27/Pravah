import { z } from "zod";

export const DISRUPTION_STATUSES = ["active", "monitoring", "resolved"];
export const EVIDENCE_SOURCE_TYPES = ["field_report", "weather", "fleet_telemetry", "ml_prediction", "news"];
// Re-exported from field-reports for consistency — a disruption's type is
// always one of the same 5 values a field report can be classified as.
export const DISRUPTION_TYPES = ["landslide", "flood", "road_damage", "bridge_damage", "congestion"];

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  zone_id: z.coerce.number().int().positive().optional(),
  type: z.enum(DISRUPTION_TYPES).optional(),
  status: z.enum(DISRUPTION_STATUSES).optional(),
  min_confidence: z.coerce.number().min(0).max(1).optional(),
});

// POST /disruptions/:id/evidence — reporter_id isn't accepted here even
// for source_type = field_report; incidents.service.js#addEvidence sets it
// from the authenticated requester, never from the request body, so a
// caller can't attribute manually-added evidence to someone else.
export const addEvidenceSchema = z.object({
  source_type: z.enum(EVIDENCE_SOURCE_TYPES),
  supports: z.boolean(),
  captured_at: z.coerce.date().optional(), // defaults to now() in the service
});

// Officer override only — "active" is set exclusively by ingestReport()
// creating a new disruption, never by this endpoint.
export const updateStatusSchema = z.object({
  status: z.enum(["monitoring", "resolved"]),
});
