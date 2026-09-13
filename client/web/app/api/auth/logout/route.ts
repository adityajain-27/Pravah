import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { API_BASE_URL } from "@/lib/config";
import { REFRESH_COOKIE, ROLE_COOKIE, UID_COOKIE } from "../login/cookies";

export const runtime = "nodejs";

// Revokes the refresh token server-side (auth.repository.js#revokeToken) —
// clearing the cookie alone would leave a still-valid token sitting in the
// DB. Best-effort: if the backend call fails, we still clear local cookies
// so the browser is logged out either way.
export async function POST() {
  const jar = await cookies();
  const refresh_token = jar.get(REFRESH_COOKIE)?.value;

  if (refresh_token) {
    await fetch(`${API_BASE_URL}/auth/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token }),
      cache: "no-store",
    }).catch(() => {});
  }

  jar.delete({ name: REFRESH_COOKIE, path: "/api/auth" });
  jar.delete({ name: ROLE_COOKIE, path: "/" });
  jar.delete({ name: UID_COOKIE, path: "/" });

  return NextResponse.json({ ok: true, data: { loggedOut: true } });
}