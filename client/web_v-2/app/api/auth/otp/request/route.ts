import { NextResponse } from "next/server";
import { API_BASE_URL } from "@/lib/config";
export const runtime = "nodejs";

// POST { identifier } -> real backend POST /auth/otp/request (SMS/email OTP,
// otpRateLimit-guarded server-side). No cookies to set here — this only
// triggers delivery of a 6-digit code, /auth/otp/verify is what logs in.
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

  const upstream = await fetch(`${API_BASE_URL}/auth/otp/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  const payload = await upstream.json().catch(() => null);
  return NextResponse.json(
    payload ?? { ok: false, error: { code: "OTP_REQUEST_FAILED", message: "Could not send code" } },
    { status: upstream.status || 500 },
  );
}
