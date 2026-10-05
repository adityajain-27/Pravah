import { NextResponse, type NextRequest } from "next/server";
import { ROLE_COOKIE } from "@/app/api/auth/login/cookies";
import { canAccess, isProtectedPath } from "@/lib/roles";

// This file did not exist in the repo at all — command-center/reports/routes
// were reachable by anyone, signed in or not. It reads the ROLE_COOKIE
// (httpOnly, path=/, set by app/api/auth/login and app/api/auth/refresh)
// rather than the access token, exactly as those routes' own comments say
// it should: "read by middleware.ts for route-gating only". The access
// token itself never leaves memory (see store/authStore.ts), so it can't be
// read here — this is a fast, coarse gate; every real write still goes
// through requireAuth/requireRole on the actual API.

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (!isProtectedPath(pathname)) return NextResponse.next();

  const role = req.cookies.get(ROLE_COOKIE)?.value;

  if (!role) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (!canAccess(role, pathname)) {
    // Signed in, but this route isn't open to their role (see ROUTE_ACCESS in
    // lib/roles.ts) — send them home rather than into a page that would 403.
    return NextResponse.redirect(new URL("/", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/command-center/:path*",
    "/situational-awareness/:path*",
    "/reports/:path*",
    "/disruptions/:path*",
    "/dispatch/:path*",
    "/routes/:path*",
    "/fleet/:path*",
    "/staff/:path*",
    "/shipments/:path*",
    "/trips/:path*",
  ],
};
