import { z } from "zod";

export const SUPPLY_GAP_SEVERITIES = ["watch", "shortage", "critical"];

export const supplyGapsQuerySchema = z.object({
  zone_id: z.coerce.number().int().positive().optional(),
  severity: z.enum(SUPPLY_GAP_SEVERITIES).optional(),
  is_cut_off: z.coerce.boolean().optional(),
});

export const bottlenecksQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
