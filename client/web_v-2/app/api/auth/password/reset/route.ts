import { NextResponse } from "next/server";
import { API_BASE_URL } from "@/lib/config";
export const runtime = "nodejs";

// POST { identifier, otp, new_password } -> real backend POST /auth/password/reset. Pass-through; no cookies (user signs in afterwards).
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

  const upstream = await fetch(`${API_BASE_URL}/auth/password/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  const payload = await upstream.json().catch(() => null);
  return NextResponse.json(
    payload ?? { ok: false, error: { code: "RESET_FAILED", message: "Could not reset password" } },
    { status: upstream.status || 500 },
  );
}
