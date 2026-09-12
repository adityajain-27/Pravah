// Shared by login/refresh/logout route handlers so the three of them can
// never disagree on cookie names or flags.

export const REFRESH_COOKIE = "pravah_rt";   // httpOnly, path=/api/auth only — the actual credential
export const ROLE_COOKIE = "pravah_role";    // httpOnly, path=/ — read by middleware.ts for route-gating only
export const UID_COOKIE = "pravah_uid";      // httpOnly, path=/ — convenience, not security-relevant

export function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    // Ceiling only — the backend's own expires_at on the refresh_token row
    // (server/src/config/env.js#REFRESH_TOKEN_TTL_DAYS) is what actually
    // governs session lifetime. This just stops the cookie outliving that
    // by an unreasonable amount if something goes wrong.
    maxAge: 60 * 60 * 24 * 30,
  };
}