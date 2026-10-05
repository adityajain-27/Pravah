"use client";

// Slice F wrappers: user management, self profile, bridge list with pagination meta.
// Server truth: server/src/modules/users and modules/infrastructure/bridges.

import { http } from "@/lib/api/http";
import type { Role } from "@/lib/roles";
import type { Bridge } from "@/lib/types/api";
import type { AuthUser, PreferredLanguage } from "@/lib/types/auth";

export type PageMeta = { page: number; limit: number; total: number; pages: number; hasNext: boolean };

/** GET /users row. PUBLIC_SELECT also returns reliability_alpha/beta and fcm_token; we ignore those. */
export type AdminUser = {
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
};

/** GET /users — server only supports page + limit (no search, no role filter). */
export function fetchUsersPage(page: number, limit: number): Promise<{ data: AdminUser[]; meta: PageMeta }> {
  return http.paginated<AdminUser[]>(`/users?page=${page}&limit=${limit}`);
}

export function updateUserRole(userId: string, role: Role): Promise<AdminUser> {
  return http.patch<AdminUser>(`/users/${userId}/role`, { role });
}

/** PATCH /users/:id — self may change name / preferred_language only; district_id is admin-only. */
export function updateUserProfile(
  userId: string,
  body: { name?: string; preferred_language?: PreferredLanguage },
): Promise<AdminUser> {
  return http.patch<AdminUser>(`/users/${userId}`, body);
}

/** GET /auth/me — includes computed `reliability`. */
export function fetchMe(): Promise<AuthUser> {
  return http.get<AuthUser>("/auth/me");
}

export type BridgeFilters = { page: number; limit: number; zoneId?: number; maxLoadRatingT?: number };

export function fetchBridgesPage(f: BridgeFilters): Promise<{ data: Bridge[]; meta: PageMeta }> {
  const p = new URLSearchParams({ page: String(f.page), limit: String(f.limit) });
  if (f.zoneId != null) p.set("zone_id", String(f.zoneId));
  if (f.maxLoadRatingT != null) p.set("max_load_rating_t", String(f.maxLoadRatingT));
  return http.paginated<Bridge[]>(`/bridges?${p.toString()}`);
}
