// Mirrors server/src/prisma/schema.prisma `model User` (minus password_hash /
// otp_code_hash, which auth.service.js#toPublicUser already strips server-side)
// and the extra `reliability` field auth.service.js#me computes on top of it.

import type { Role } from "@/lib/roles";

export type PreferredLanguage = "en" | "hi" | "as";

export type AuthUser = {
  user_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  role: Role;
  district_id: number | null;
  preferred_language: PreferredLanguage;
  is_verified: boolean;
  reports_confirmed: number;
  reports_rejected: number;
  last_seen_at: string | null;
  created_at: string;
  // Only present from GET /auth/me (auth.service.js#me computes
  // alpha / (alpha + beta) server-side) — absent right after login.
  reliability?: number;
};

/** Shape of the `data` field in POST /auth/login and /auth/register's `{ok,data}` envelope. */
export type LoginResult = {
  access_token: string;
  refresh_token: string;
  user: AuthUser;
};

export type ApiErrorBody = {
  ok: false;
  error: { code: string; message: string; details?: unknown };
};