import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { API_BASE_URL } from "@/lib/config";
import { REFRESH_COOKIE, ROLE_COOKIE, UID_COOKIE, cookieOptions } from "../login//cookies";

export const runtime = "nodejs";

// Called two ways:
//  1. On every page load (authStore#bootstrap) — the access token lives only
//     in memory, so a hard refresh has none; this exchanges the httpOnly
//     refresh cookie for a new access token without the user re-typing a
//     password.
//  2. From lib/api/http.ts when a request comes back 401 TOKEN_EXPIRED —
//     get a new access token, retry the original call once.
//
// Mirrors auth.service.js#refresh's rotation exactly: every call here
// consumes the current refresh token and issues a new one. If the backend
// reports TOKEN_REUSED (someone replayed an old, already-rotated token —
// theft or a double-submit), every session for that user dies server-side;
// we just clear cookies and report "no session" here.
export async function POST() {
  const jar = await cookies();
  const refresh_token = jar.get(REFRESH_COOKIE)?.value;

  if (!refresh_token) {
    return NextResponse.json(
      { ok: false, error: { code: "NO_SESSION", message: "Not logged in" } },
      { status: 401 },
    );
  }

  const upstream = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token }),
    cache: "no-store",
  });

  const payload = await upstream.json().catch(() => null);

  if (!upstream.ok || !payload?.ok) {
    jar.delete({ name: REFRESH_COOKIE, path: "/api/auth" });
    jar.delete({ name: ROLE_COOKIE, path: "/" });
    jar.delete({ name: UID_COOKIE, path: "/" });
    return NextResponse.json(
      payload ?? { ok: false, error: { code: "SESSION_EXPIRED", message: "Session expired" } },
      { status: upstream.status || 401 },
    );
  }

  const { access_token, refresh_token: rotated, user } = payload.data;
  jar.set(REFRESH_COOKIE, rotated, { ...cookieOptions(), path: "/api/auth" });
  jar.set(ROLE_COOKIE, user.role, cookieOptions());
  jar.set(UID_COOKIE, user.user_id, cookieOptions());

  return NextResponse.json({ ok: true, data: { access_token, user } });
}