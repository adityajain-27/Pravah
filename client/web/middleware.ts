import { NextResponse, type NextRequest } from "next/server";
import { ROLE_COOKIE } from "@/app/api/auth/login/cookies";
import { isCentralAuthority } from "@/lib/roles";

// This file did not exist in the repo at all — command-center/reports/routes
// were reachable by anyone, signed in or not. It reads the ROLE_COOKIE
// (httpOnly, path=/, set by app/api/auth/login and app/api/auth/refresh)
// rather than the access token, exactly as those routes' own comments say
// it should: "read by middleware.ts for route-gating only". The access
// token itself never leaves memory (see store/authStore.ts), so it can't be
// read here — this is a fast, coarse gate; every real write still goes
// through requireAuth/requireRole on the actual API.

const PROTECTED_PREFIXES = [
  "/command-center",
  "/situational-awareness",
  "/reports",
  "/disruptions",
  "/dispatch",
  "/routes",
  "/fleet",
  "/staff",
  "/shipments",
];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const isProtected = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  if (!isProtected) return NextResponse.next();

  const role = req.cookies.get(ROLE_COOKIE)?.value;

  if (!role) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (!isCentralAuthority(role)) {
    // pwd_engineer/logistician/driver/citizen: no dashboard access — this
    // console is Central Authority only, per lib/roles.ts. There's no
    // Field Officer Portal page yet (Phase 4+), so send them home rather
    // than into a route their role can't use.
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
  ],
};
