"use client";

// Staff (driver / field officer) creation — server/src/modules/users' new
// POST /users. Admin-only: this is the sole path to create a driver or
// district_officer account, since POST /auth/register hardcodes "citizen".

import { http } from "@/lib/api/http";
import type { UserSummary } from "@/lib/types/api";

export type CreateStaffInput = {
  name: string;
  phone?: string;
  email?: string;
  password: string;
  role: "driver" | "district_officer";
  district_id?: number;
};

export async function fetchStaff(): Promise<UserSummary[]> {
  const { data } = await http.paginated<UserSummary[]>("/users?limit=100");
  return data;
}

export function createStaff(input: CreateStaffInput): Promise<UserSummary> {
  return http.post<UserSummary>("/users", input);
}

/** Admin-only. Removes the account and any trips they were driving. */
export function deleteStaff(userId: string): Promise<unknown> {
  return http.del(`/users/${userId}`);
}
