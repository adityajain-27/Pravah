import { AuthGuard } from "@/components/command/AuthGuard";

// This layout wraps every page inside (dashboard)/ — command-center, fleet,
// dispatch, etc. — with AuthGuard. The guard handles:
//
//   • Normal navigation: middleware already blocked the request, but this
//     provides a client-side fallback in case the cookie was missing only
//     briefly (e.g. clock skew).
//
//   • bfcache back-button: the browser may restore any of these pages from
//     memory without making a request, bypassing middleware entirely. The
//     guard's "pageshow" listener forces a fresh bootstrap check and
//     redirects to /login if the refresh cookie is gone (i.e. after logout).
//
// This file intentionally has NO "use client" — it's a Server Component so
// Next.js can still statically analyse the route tree. AuthGuard itself
// is the client boundary.
export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AuthGuard>{children}</AuthGuard>;
}
