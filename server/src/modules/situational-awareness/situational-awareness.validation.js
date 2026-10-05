import { z } from "zod";

export const SUPPLY_GAP_SEVERITIES = ["watch", "shortage", "critical"];

// NOT z.coerce.boolean() — that's JS Boolean() semantics, so every
// non-empty string is true: "false" -> true, "0" -> true. A query param
// is always a string, so ?is_cut_off=false filtered for true. Verified
// against zod 4.6.1.
const queryBool = z.enum(["true", "false"]).transform((s) => s === "true");

export const supplyGapsQuerySchema = z.object({
  zone_id: z.coerce.number().int().positive().optional(),
  severity: z.enum(SUPPLY_GAP_SEVERITIES).optional(),
  is_cut_off: queryBool.optional(),
});

export const bottlenecksQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// Shared by /connectivity and /accessibility — both read the `districts`
// table that ai_server/analysis_engine/dist_connectivity.py refreshes
// every 30 minutes.
const districtScoreFilters = {
  // district_id == administrative_zones.zone_id
  zone_id: z.coerce.number().int().positive().optional(),
  state_name: z.string().trim().min(1).max(100).optional(),
  // Only districts whose external connectivity is <= this value (0..1).
  max_connectivity: z.coerce.number().min(0).max(1).optional(),
  // true -> connectivity < CUT_OFF_THRESHOLD, false -> >= threshold.
  // Districts that were never computed (NULL) match neither.
  is_cut_off: queryBool.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(125),
};

export const connectivityQuerySchema = z.object(districtScoreFilters);

export const accessibilityQuerySchema = z.object({
  ...districtScoreFilters,
  // Filter by the composite band (see service: accessibilityBand()).
  band: z.enum(["good", "degraded", "poor", "isolated"]).optional(),
});
