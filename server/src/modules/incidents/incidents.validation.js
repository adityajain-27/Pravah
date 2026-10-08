import { z } from "zod";

export const DISRUPTION_STATUSES = ["active", "monitoring", "resolved"];
export const EVIDENCE_SOURCE_TYPES = ["field_report", "weather", "fleet_telemetry", "ml_prediction", "news"];
// Re-exported from schema.prisma DisruptionOrReportType enum
export const DISRUPTION_TYPES = [
  "landslide",
  "flood",
  "road_damage",
  "bridge_damage",
  "congestion",
  "road_blockage",
  "traffic_disruption",
  "other",
];

export const createDisruptionSchema = z
  .object({
    text: z.string().min(3).optional(),
    description: z.string().optional(),
    title: z.string().max(255).optional(),
    highway_ref: z.string().max(50).optional(),
    landmark_a: z.string().max(100).optional(),
    landmark_b: z.string().max(100).optional(),
    lon: z.coerce.number().min(-180).max(180).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    coordinates: z
      .union([
        z.array(z.coerce.number()).length(2),
        z.object({
          lat: z.coerce.number().min(-90).max(90),
          lng: z.coerce.number().min(-180).max(180).optional(),
          lon: z.coerce.number().min(-180).max(180).optional(),
        }),
      ])
      .optional(),
    type: z
      .enum(["landslide", "flood", "construction", "traffic", ...DISRUPTION_TYPES])
      .default("landslide"),
    severity: z.enum(["unknown", "low", "medium", "high", "critical"]).default("critical"),
    buffer_km: z.coerce.number().positive().default(1),
    buffer_m: z.coerce.number().positive().optional(),
    speed_factor: z.coerce.number().positive().max(1).default(0.007),
    speed_reduction_percent: z.coerce.number().positive().optional(),
    source_ref: z.string().max(255).optional(),
    zone_id: z.coerce.number().int().positive().optional(),
    started_at: z.coerce.date().optional(),
    expected_clear_at: z.coerce.date().optional(),
  })
  .refine(
    (data) => {
      const hasText = Boolean((data.text || data.description || data.title || "").trim());
      const hasCorridor = Boolean(data.highway_ref || (data.landmark_a && data.landmark_b));
      const hasDirect = (data.lat ?? data.latitude) != null && (data.lon ?? data.lng ?? data.longitude) != null;
      const hasCoords = data.coordinates != null;
      return hasText || hasCorridor || hasDirect || hasCoords;
    },
    { message: "Disruption text (e.g. 'Landslide on NH-13 between Bomdila and Dirang') is required" }
  );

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
