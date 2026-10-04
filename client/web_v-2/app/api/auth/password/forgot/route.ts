import { NextResponse } from "next/server";
import { API_BASE_URL } from "@/lib/config";
export const runtime = "nodejs";

// POST { identifier } -> real backend POST /auth/password/forgot (sends a reset OTP). Pass-through; no cookies.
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

  const upstream = await fetch(`${API_BASE_URL}/auth/password/forgot`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  const payload = await upstream.json().catch(() => null);
  return NextResponse.json(
    payload ?? { ok: false, error: { code: "FORGOT_FAILED", message: "Could not send code" } },
    { status: upstream.status || 500 },
  );
}
