"use client";

// Operational plumbing that existed server-side with no UI: the signed-in
// user's notification inbox, a reporter's trust score, and the GPS trail for
// a trip.

import { http } from "@/lib/api/http";
import type { GpsPingRow, NotificationRow, UserReliability } from "@/lib/types/api";

export async function fetchMyNotifications(limit = 30): Promise<NotificationRow[]> {
  const { data } = await http.paginated<NotificationRow[]>(`/notifications/me?limit=${limit}`);
  return data;
}

export function markNotificationRead(id: number): Promise<unknown> {
  return http.patch(`/notifications/${id}/read`);
}

/**
 * The Beta-prior trust score behind a reporter — alpha/(alpha+beta), already
 * divided server-side. This is what the confidence engine weights a
 * field_report by, so showing it next to a pending report is the difference
 * between "someone said so" and "someone with a 91% track record said so".
 *
 * districtScope applies: an officer gets 404, not 403, for a user outside
 * their district.
 */
export function fetchUserReliability(userId: string): Promise<UserReliability> {
  return http.get<UserReliability>(`/users/${userId}/reliability`);
}

/** Ordered ts ASC server-side, so the result is already a drawable trail. */
export function fetchTripGpsHistory(tripId: number, limit = 500): Promise<GpsPingRow[]> {
  return http.get<GpsPingRow[]>(`/gps/trips/${tripId}/history?limit=${limit}`);
}
