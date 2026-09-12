import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { API_BASE_URL } from "@/lib/config";
import { REFRESH_COOKIE, ROLE_COOKIE, UID_COOKIE, cookieOptions } from "../../login/cookies";
export const runtime = "nodejs";

// POST { identifier, otp } -> real backend POST /auth/otp/verify. Same
// cookie-setting shape as app/api/auth/login/route.ts's password path —
// OTP is a second way to reach the same session, not a different session
// model, so it sets the exact same three httpOnly cookies.
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: "BAD_REQUEST", message: "Invalid JSON body" } },
      { status: 400 },
    );
  }

  const upstream = await fetch(`${API_BASE_URL}/auth/otp/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  const payload = await upstream.json().catch(() => null);

  if (!upstream.ok || !payload?.ok) {
    return NextResponse.json(
      payload ?? { ok: false, error: { code: "OTP_VERIFY_FAILED", message: "Invalid or expired code" } },
      { status: upstream.status || 401 },
    );
  }

  const { access_token, refresh_token, user } = payload.data;
  const jar = await cookies();
  jar.set(REFRESH_COOKIE, refresh_token, { ...cookieOptions(), path: "/api/auth" });
  jar.set(ROLE_COOKIE, user.role, cookieOptions());
  jar.set(UID_COOKIE, user.user_id, cookieOptions());

  return NextResponse.json({ ok: true, data: { access_token, user } });
}
