import { z } from "zod";

export const tripIdParamSchema = z.object({ tripId: z.coerce.number().int().positive() });

// Mirrors scripts/simulate_gps.py's --speed-kmh/--interval/--loop flags —
// same defaults, so a sim started from the dashboard walks the same as one
// started from the terminal.
export const startSchema = z.object({
  speed_kmh: z.coerce.number().min(1).max(200).default(45),
  interval_s: z.coerce.number().min(1).max(60).default(3),
  loop: z.coerce.boolean().default(false),
});
