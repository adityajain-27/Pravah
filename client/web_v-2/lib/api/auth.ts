// Calls the Next BFF routes (app/api/auth/*), never the backend directly, so
// the refresh/role cookies can be set httpOnly. Errors are thrown as ApiError.
import { ApiError } from "@/lib/api/http";
import type { LoginResult, PreferredLanguage } from "@/lib/types/auth";

async function bff<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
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

export type RegisterInput = {
  name: string;
  /** 10-digit Indian mobile. At least one of phone/email is required. */
  phone?: string;
  email?: string;
  password: string;
  preferred_language?: PreferredLanguage;
  district_id?: number;
};

/** Self-registration always creates a citizen; the BFF also signs the user in. */
export function register(input: RegisterInput): Promise<Pick<LoginResult, "access_token" | "user">> {
  return bff("/api/auth/register", input);
}

export function forgotPassword(identifier: string): Promise<unknown> {
  return bff("/api/auth/password/forgot", { identifier });
}

export function resetPassword(input: { identifier: string; otp: string; new_password: string }): Promise<unknown> {
  return bff("/api/auth/password/reset", input);
}
