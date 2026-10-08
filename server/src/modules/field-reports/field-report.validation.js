import { z } from "zod";

// Matches the Prisma enums in schema.prisma (DisruptionOrReportType /
// Severity / FieldReportStatus) — keep these in sync if the schema enum
// ever changes.
export const REPORT_TYPES = ["landslide", "flood", "road_damage", "bridge_damage", "congestion", "other"];
export const SEVERITIES = ["low", "medium", "high", "critical"];
export const REPORT_STATUSES = ["pending", "confirmed", "rejected"];

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

// docs/SERVER_PLAN.md §8.3: captured_at drives all recency decay in the
// confidence engine, so it must be client-supplied (device capture time,
// not server arrival time) and sanity-clamped — a report claiming to be
// from days ago or from the future is either clock skew or bad data,
// either way not something decay math should be trusted to handle.
const capturedAt = z.coerce
  .date()
  .refine((d) => d.getTime() >= Date.now() - 7 * 24 * 60 * 60 * 1000, {
    message: "captured_at cannot be more than 7 days in the past",
  })
  .refine((d) => d.getTime() <= Date.now() + 60 * 60 * 1000, {
    message: "captured_at cannot be more than 1 hour in the future",
  });

// Matches ALLOWED_CONTENT_TYPES in storage.client.js — kept as a literal
// enum here (not imported) since validation files hold no logic per
// CLAUDE.md's module pattern; storage.client.js re-checks this itself too.
export const photoUploadUrlSchema = z.object({
  content_type: z.enum(["image/jpeg", "image/png", "image/webp"]),
});

export const submitReportSchema = z.object({
  client_report_id: z.uuid(), // device-generated idempotency key
  lon: z.coerce.number().min(-180).max(180), // lon FIRST — matches ST_MakePoint(lon, lat)
  lat: z.coerce.number().min(-90).max(90),
  gps_accuracy_m: z.coerce.number().min(0).max(10000).optional(),
  type: z.enum(REPORT_TYPES),
  severity: z.enum(SEVERITIES),
  photo_keys: z.array(z.string().max(300)).max(6).default([]),
  note: z.string().max(5000).optional(),
  captured_at: capturedAt,
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(REPORT_STATUSES).optional(),
  type: z.enum(REPORT_TYPES).optional(),
});

export const updateStatusSchema = z
  .object({
    status: z.enum(["confirmed", "rejected"]),
    note: z.string().trim().max(500).optional(),
  })
  .refine((b) => b.status !== "rejected" || (b.note && b.note.length > 0), {
    path: ["note"],
    message: "A reason is required when rejecting a report",
  });

// The reporter picks between the ambiguous candidates the snap attempt
// returned (see field-report.service.js#resolveSnapAmbiguity) — segment_id
// is required and must be one PostGIS actually offered, not an arbitrary one.
export const resolveSnapSchema = z.object({
  segment_id: z.coerce.bigint(),
});

// Posted by the ML service via POST /internal/field-reports/:id/score
// (requireInternalAuth, not requireAuth — see field-report.routes.js).
// No `score` column exists in schema.prisma yet, so this value isn't
// persisted; it's applied in-line against FIELD_REPORT_AUTO_CONFIRM_SCORE
// to decide confirmed vs. staying pending. Revisit once that column lands.
export const scoreReportSchema = z.object({
  score: z.coerce.number().min(0).max(1),
});