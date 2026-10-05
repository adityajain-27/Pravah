import { ApiError } from "@/lib/api/http";
import { canAccess, homePathForRole } from "@/lib/roles";

/** Same-origin path only: must start with a single "/", no backslashes/control chars, not /login itself. */
export function safeNext(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || /[\\\u0000-\u001f]/.test(raw)) return null;
  try {
    const u = new URL(raw, "http://local.invalid");
    if (u.origin !== "http://local.invalid") return null;
    if (u.pathname === "/login" || u.pathname.startsWith("/login/")) return null;
    return u.pathname + u.search + u.hash;
  } catch {
    return null;
  }
}

export function destinationFor(role: string, next: string | null): string {
  if (next) {
    const pathname = next.split(/[?#]/)[0];
    if (canAccess(role, pathname)) return next;
  }
  return homePathForRole(role);
}

const PHONE = /^[6-9]\d{9}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Trims; strips spaces/dashes and a +91/91/0 prefix from phone-looking input. Emails are lowercased. */
export function normalizeIdentifier(raw: string): string {
  const v = raw.trim();
  if (v.includes("@")) return v.toLowerCase();
  const digits = v.replace(/[\s-]/g, "");
  const m = digits.match(/^(?:\+91|91|0)(\d{10})$/);
  return m ? m[1] : digits;
}

export const isPhone = (v: string) => PHONE.test(v);
export const isEmail = (v: string) => EMAIL.test(v);
export const isIdentifier = (v: string) => isPhone(v) || isEmail(v);

export type FlowKind = "login" | "otpRequest" | "otpVerify" | "forgot" | "reset" | "register";

/** Maps a thrown error to a key in the `auth` namespace. Login errors never reveal whether an account exists. */
export function errorKey(err: unknown, kind: FlowKind): string {
  if (!(err instanceof ApiError)) return "errors.network";
  if (err.status === 0 || err.code === "NETWORK") return "errors.network";
  if (err.status === 429 || err.code === "RATE_LIMITED") return "errors.rateLimited";
  if (err.code === "OTP_EXPIRED") return "errors.otpExpired";
  if (err.code === "OTP_INVALID") return "errors.otpInvalid";
  if (err.code === "TOKEN_EXPIRED" || err.code === "TOKEN_INVALID") return "errors.tokenExpired";
  if (err.code === "TOKEN_REUSED") return "errors.tokenReused";
  if (err.status === 409) return "errors.conflict";
  if (err.status >= 500) return "errors.server";
  if (err.status === 400 || err.status === 422) return kind === "register" || kind === "reset" ? "errors.validation" : "errors.invalidInput";
  if (err.status === 401 || err.status === 403) return kind === "login" ? "errors.invalidCredentials" : "errors.unauthorized";
  return "errors.generic";
}
