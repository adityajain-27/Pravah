import { z } from "zod";

// Matches the Prisma enums in schema.prisma (RiskType / RiskHorizon) —
// keep in sync if the schema enum ever changes. Horizon values are the
// JS-side names (Prisma @map's them to '24h'/'72h' at the DB layer).
export const RISK_TYPES = ["landslide", "flood", "congestion"];
export const RISK_HORIZONS = ["24h", "72h"];

export const segmentIdParamSchema = z.object({
  id: z.coerce.bigint(),
});

export const heatmapQuerySchema = z
  .object({
    min_lon: z.coerce.number().min(-180).max(180),
    min_lat: z.coerce.number().min(-90).max(90),
    max_lon: z.coerce.number().min(-180).max(180),
    max_lat: z.coerce.number().min(-90).max(90),
    risk_type: z.enum(RISK_TYPES).optional(),
    horizon: z.enum(RISK_HORIZONS).optional(),
  })
  .refine((d) => d.max_lon > d.min_lon && d.max_lat > d.min_lat, {
    message: "max_lon/max_lat must be greater than min_lon/min_lat",
  });

export const refreshBodySchema = z.object({
  horizon: z.enum(RISK_HORIZONS).default("24h"),
});
