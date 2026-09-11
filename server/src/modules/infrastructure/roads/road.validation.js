import { z } from "zod";

// Matches the Prisma enum SegmentStatus in schema.prisma — keep in sync.
export const SEGMENT_STATUSES = ["open", "soft_avoid", "heavy_avoid", "impassable"];

export const segmentIdParamSchema = z.object({
  id: z.coerce.bigint(),
});

// docs/SERVER_PLAN.md §8.5: the actual guard against a state-wide box is in
// road.repository.js (LIMIT 5000 + ST_SimplifyPreserveTopology at low zoom),
// not here — this only validates the box is well-formed.
export const bboxQuerySchema = z
  .object({
    min_lon: z.coerce.number().min(-180).max(180),
    min_lat: z.coerce.number().min(-90).max(90),
    max_lon: z.coerce.number().min(-180).max(180),
    max_lat: z.coerce.number().min(-90).max(90),
    zoom: z.coerce.number().int().min(0).max(22).default(12),
  })
  .refine((d) => d.max_lon > d.min_lon && d.max_lat > d.min_lat, {
    message: "max_lon/max_lat must be greater than min_lon/min_lat",
  });

// GET /roads/state accepts the same box, no zoom needed — it's a flat
// status/confidence read, not a geometry simplification.
export const stateQuerySchema = z.object({
  min_lon: z.coerce.number().min(-180).max(180),
  min_lat: z.coerce.number().min(-90).max(90),
  max_lon: z.coerce.number().min(-180).max(180),
  max_lat: z.coerce.number().min(-90).max(90),
}).refine((d) => d.max_lon > d.min_lon && d.max_lat > d.min_lat, {
  message: "max_lon/max_lat must be greater than min_lon/min_lat",
});

// PATCH /roads/segments/:id/state — officer manual override.
export const updateStateSchema = z
  .object({
    status: z.enum(SEGMENT_STATUSES).optional(),
    confidence: z.coerce.number().min(0).max(1).optional(),
    predicted_risk_24h: z.coerce.number().min(0).max(1).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: "At least one field is required" });
