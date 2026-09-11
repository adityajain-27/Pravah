import { z } from "zod";

export const idParamSchema = z.object({
  id: z.coerce.bigint(),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  zone_id: z.coerce.number().int().optional(),
  max_load_rating_t: z.coerce.number().positive().optional(),
});

export const updateRatingSchema = z.object({
  bridge_load_rating_t: z.coerce.number().positive().max(9999.99).optional(),
  max_height_m: z.coerce.number().positive().max(99.99).optional(),
}).refine((d) => Object.keys(d).length > 0, { message: "At least one field is required" });
