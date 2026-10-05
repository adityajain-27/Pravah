// Sign-in calls that keep the server's error `code` (authStore.login/verifyOtp
// collapse errors to a message string, which loses OTP_*/RATE_LIMITED). Same BFF
// routes, same in-memory session write via authStore._setSession.
import { ApiError } from "@/lib/api/http";
import { useAuthStore } from "@/store/authStore";
import type { AuthUser } from "@/lib/types/auth";

async function bff<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Network request failed");
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok || payload?.ok === false) {
    throw new ApiError(
      res.status,
      payload?.error?.code ?? "UNKNOWN",
      payload?.error?.message ?? `Request failed: ${res.status}`,
      payload?.error?.details,
    );
  }
  return (payload?.data ?? payload) as T;
}

type Session = { access_token: string; user: AuthUser };

function start(s: Session): AuthUser {
  useAuthStore.getState()._setSession(s.access_token, s.user);
  return s.user;
}

export async function signInWithPassword(identifier: string, password: string): Promise<AuthUser> {
  return start(await bff<Session>("/api/auth/login", { identifier, password }));
}

export async function sendOtp(identifier: string): Promise<void> {
  await bff("/api/auth/otp/request", { identifier });
}

export async function signInWithOtp(identifier: string, otp: string): Promise<AuthUser> {
  return start(await bff<Session>("/api/auth/otp/verify", { identifier, otp }));
}

/** Call after lib/api/auth.register() succeeds (the BFF already set the cookies). */
export function startSession(s: Session): AuthUser {
  return start(s);
}
