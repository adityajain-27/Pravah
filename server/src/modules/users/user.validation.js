import { z } from "zod";

const phone = z.string().regex(/^[6-9]\d{9}$/, "10-digit Indian mobile number");

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const idParamSchema = z.object({ id: z.uuid() });

// Admin-only creation: driver or field officer, never citizen/admin/etc —
// those roles come from self-registration or the separate role-change route.
export const createSchema = z.object({
  name: z.string().min(2).max(120),
  phone: phone.optional(),
  email: z.email().optional(),
  password: z.string().min(8).max(128),
  role: z.enum(["driver", "district_officer"]),
  district_id: z.coerce.number().int().positive().optional(),
}).refine((d) => d.phone || d.email, { message: "phone or email is required" });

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
