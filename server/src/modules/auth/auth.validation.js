import { z } from "zod";

const phone = z.string().regex(/^[6-9]\d{9}$/, "10-digit Indian mobile number");

export const registerSchema = z.object({
  name: z.string().min(2).max(120),
  phone: phone.optional(),
  email: z.email().optional(),
  password: z.string().min(8).max(128),
  preferred_language: z.enum(["en", "hi", "as"]).default("en"),
  district_id: z.coerce.number().int().positive().optional(),
}).refine((d) => d.phone || d.email, { message: "phone or email is required" });
// NOTE: no `role` field. Self-registration cannot choose a role — role is
// forced to "citizen" in the service. Role changes are an admin-only action.

export const loginSchema = z.object({
  identifier: z.string().min(3),
  password: z.string().min(1),
});

export const otpRequestSchema = z.object({ identifier: z.string().min(3) });

export const otpVerifySchema = z.object({
  identifier: z.string().min(3),
  otp: z.string().length(6).regex(/^\d{6}$/),
});

export const refreshSchema = z.object({ refresh_token: z.string().min(20) });

export const forgotPasswordSchema = z.object({ identifier: z.string().min(3) });

export const resetPasswordSchema = z.object({
  identifier: z.string().min(3),
  otp: z.string().length(6).regex(/^\d{6}$/),
  new_password: z.string().min(8).max(128),
});
