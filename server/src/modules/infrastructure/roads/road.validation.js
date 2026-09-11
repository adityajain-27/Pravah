import { z } from "zod";

// Matches the Prisma enum SegmentStatus in schema.prisma — keep in sync.
export const SEGMENT_STATUSES = ["open", "soft_avoid", "heavy_avoid", "impassable"];

export const idParamSchema = z.object({
  id: z.coerce.bigint(),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  zone_id: z.coerce.number().int().optional(),
  status: z.enum(SEGMENT_STATUSES).optional(),
  highway: z.string().trim().min(1).max(50).optional(),
});

export const updateStateSchema = z.object({
  status: z.enum(SEGMENT_STATUSES).optional(),
  confidence: z.coerce.number().min(0).max(1).optional(),
  predicted_risk_24h: z.coerce.number().min(0).max(1).optional(),
}).refine((d) => Object.keys(d).length > 0, { message: "At least one field is required" });
