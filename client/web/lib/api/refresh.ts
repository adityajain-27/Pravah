"use client";

// The one place the refresh-token rotation happens. Both authStore#bootstrap
// and lib/api/http.ts's 401 handler call through here so they can never fire
// two independent rotations at the same token.
//
// Guarded at two levels, because the token is single-use and shared:
//
//  1. `refreshPromise` — within THIS tab, five components 401'ing in the same
//     tick share one call instead of racing.
//  2. withRefreshLock — across ALL tabs of this origin. The refresh token
//     lives in the httpOnly `pravah_rt` cookie, which every tab shares, and
//     auth.service.js#refresh atomically claims the row: a second caller
//     presenting the same token looks like a replay, so the server calls
//     revokeAllForUser() and throws TOKEN_REUSED — killing every session, not
//     just the loser's. A module-level promise lives in one tab's JS heap and
//     cannot see another tab, so the origin-scoped Web Lock is what actually
//     prevents the cross-tab case ("switch tabs and I'm logged out").
//
// Serialising is sufficient, not just a narrower window: the token is read
// from the shared cookie jar rather than from memory, so once tab A's
// rotation lands (cookie = RT2), tab B's turn reads RT2 and rotates it
// legitimately. No tab ever re-presents a consumed token.

import { withRefreshLock } from "@/lib/auth/refresh-lock";
import type { AuthUser } from "@/lib/types/auth";
import { useAuthStore } from "@/store/authStore";

type RefreshResponse = {
  ok: boolean;
  data?: {
    access_token: string;
    user: AuthUser;
  };
};

let refreshPromise: Promise<boolean> | null = null;

async function performRefresh(): Promise<boolean> {
  try {
    const response = await fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
      cache: "no-store",
    });

    const payload = (await response.json().catch(() => null)) as RefreshResponse | null;

    if (!response.ok || !payload?.ok || !payload.data?.access_token || !payload.data.user) {
      // Deliberately does NOT touch the store on failure. _setSession() sets
      // status: "authenticated", so calling it here (as `_setSession("", null)`)
      // marked a FAILED refresh as logged-in with an empty token and a null
      // user — every `user.name`/`user.role` read then threw, and because
      // bootstrap() early-returns while status is "authenticated", the app
      // could stay wedged in that fake-authed state.
      //
      // Clearing the session is the caller's decision: bootstrap() already
      // sets "unauthenticated" on a false return, and http.ts does the same
      // once its retry is exhausted.
      return false;
    }

    useAuthStore.getState()._setSession(
      payload.data.access_token,
      payload.data.user,
    );

    return true;
  } catch {
    return false;
  }
}

/**
 * @param staleToken The access token the caller just had rejected, if any.
 *   Used only to detect "a sibling tab already fixed this while I queued".
 *   Omit it from bootstrap(), which has no token to begin with.
 */
export function refreshSession(staleToken?: string | null): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = withRefreshLock(async () => {
      // Re-check inside the lock: if a sibling tab rotated while we queued,
      // the store already holds a NEWER token and there's nothing to do.
      // Comparing against staleToken is the important part — testing only
      // "is a token present?" would match the expired one the caller just
      // failed with and skip the refresh, so the retry would replay the same
      // dead token.
      const current = useAuthStore.getState().accessToken;
      if (current && current !== staleToken) return true;
      return performRefresh();
    })
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}
