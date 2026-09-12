import { z } from "zod";

export const SUPPLY_GAP_SEVERITIES = ["watch", "shortage", "critical"];

export const supplyGapsQuerySchema = z.object({
  zone_id: z.coerce.number().int().positive().optional(),
  severity: z.enum(SUPPLY_GAP_SEVERITIES).optional(),
  // NOT z.coerce.boolean() — that's JS Boolean() semantics, so every
  // non-empty string is true: "false" -> true, "0" -> true. A query param
  // is always a string, so ?is_cut_off=false filtered for true. Verified
  // against zod 4.6.1.
  is_cut_off: z.enum(["true", "false"]).transform((s) => s === "true").optional(),
});

export const bottlenecksQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
