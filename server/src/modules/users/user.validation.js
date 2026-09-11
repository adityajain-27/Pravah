import { z } from "zod";

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const idParamSchema = z.object({ id: z.uuid() });

// Self-update: no `role`, no `district_id` — a citizen can't hand themselves
// admin rights or move their own district by editing their own profile.
export const updateSelfSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  preferred_language: z.enum(["en", "hi", "as"]).optional(),
  fcm_token: z.string().max(300).optional(),
});

// Admin-update: same fields, plus the ones only an admin should move.
export const updateAsAdminSchema = updateSelfSchema.extend({
  district_id: z.coerce.number().int().positive().nullable().optional(),
});

export const updateRoleSchema = z.object({
  role: z.enum(["admin", "state_officer", "district_officer", "pwd_engineer", "logistician", "driver", "citizen"]),
});
