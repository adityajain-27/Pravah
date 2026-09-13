"use client";

// Cross-TAB mutual exclusion for the refresh-token rotation.
//
// Why this exists: the refresh token lives ONLY in the httpOnly `pravah_rt`
// cookie, which every tab of this origin shares. Rotation is single-use —
// auth.service.js#refresh atomically claims the row and, if it's already
// revoked, calls revokeAllForUser() and throws TOKEN_REUSED. That's correct
// security behaviour (a replayed token is indistinguishable from theft), but
// it means two tabs presenting the SAME token don't just get one failure —
// they nuke every session the user has, forcing a fresh password login.
//
// A per-tab single-flight promise can't prevent that: each tab has its own
// JS heap, so tab A's in-flight guard is invisible to tab B. The Web Locks
// API is origin-scoped and shared across tabs, so it can.
//
// Serialising is *sufficient*, not just a narrower race window: because the
// token is read from the shared cookie jar rather than from memory, once
// tab A's rotation lands (cookie = RT2), tab B's turn reads RT2 and rotates
// it legitimately to RT3. No tab ever re-presents a consumed token.
//
// The lock name is origin-scoped, so it needs no app-specific prefix beyond
// readability in devtools (Application → Background Services → Web Locks).
const LOCK_NAME = "pravah-auth-refresh";

type LockManager = {
  request: <T>(name: string, fn: () => Promise<T>) => Promise<T>;
};

/**
 * Runs `fn` while holding the app-wide refresh lock. Falls back to running it
 * unguarded where the Web Locks API is missing (Safari < 15.4, non-secure
 * origins) — that restores the old racy behaviour rather than blocking the
 * refresh outright, which would log the user out on every expiry instead of
 * only on an unlucky overlap.
 */
export function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks: LockManager | undefined =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & { locks?: LockManager }).locks
      : undefined;

  if (!locks?.request) return fn();
  return locks.request(LOCK_NAME, fn);
}
