"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/authStore";

/**
 * AuthGuard — must wrap every protected dashboard page/layout.
 *
 * Problem being solved:
 *   The browser's back-forward cache (bfcache) restores pages from memory
 *   without making a network request, so Next.js middleware (which checks the
 *   role cookie) never runs on a back-navigation. After logout the cookies are
 *   cleared and the Zustand store is reset, but bfcache just shows the old
 *   in-memory snapshot — resulting in the dashboard appearing with no access
 *   token, causing "Bearer token required" errors on every API call.
 *
 * Fix:
 *   1. On every render, if the auth store has resolved to "unauthenticated",
 *      immediately redirect to /login (replaces history so Back can't return).
 *   2. On "pageshow" (fires on bfcache restores as well as normal loads),
 *      re-run bootstrap() to re-derive the session from the httpOnly refresh
 *      cookie. If the cookie was deleted by logout, bootstrap sets status to
 *      "unauthenticated" and rule 1 kicks in.
 */
export function AuthGuard({ children }: { children: React.ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const router = useRouter();

  // Redirect as soon as we know the user is not authenticated.
  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
    }
  }, [status, router]);

  // Bootstrap on first mount (handles hard refresh / direct navigation).
  useEffect(() => {
    if (status === "idle") {
      bootstrap();
    }
  }, [status, bootstrap]);

  // Handle bfcache restores: "pageshow" fires with persisted=true when the
  // browser restores a page from the bfcache instead of fetching it fresh.
  // In that case we force a fresh bootstrap — if logout already cleared the
  // cookies, bootstrap() will set status="unauthenticated" and the effect
  // above will redirect to /login, preventing the stale dashboard from showing.
  useEffect(() => {
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        // Reset to "idle" so bootstrap() actually runs again (it short-circuits
        // if status is already "authenticated" or "loading").
        useAuthStore.setState({ status: "idle" });
        bootstrap();
      }
    };

    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, [bootstrap]);

  // While the auth check is in flight, render nothing to avoid a flash of
  // protected content. Once authenticated, render children normally.
  if (status === "idle" || status === "loading") {
    return null;
  }

  if (status === "unauthenticated") {
    // Already redirecting — render nothing so no protected UI is visible.
    return null;
  }

  return <>{children}</>;
}
