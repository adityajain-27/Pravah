import { NextResponse, type NextRequest } from "next/server";
import { ROLE_COOKIE } from "@/app/api/auth/login/cookies";
import { canAccess, homePathForRole } from "@/lib/roles";

// Reads the ROLE_COOKIE (httpOnly, path=/, set by app/api/auth/login,
// register and refresh) rather than the access token: the token lives in
// memory only (store/authStore.ts) and can't be read here. This is a fast,
// coarse gate — every real write still goes through requireAuth/requireRole
// on the API. Access rules live in lib/roles.ts (ROUTE_ACCESS / canAccess).
// Runs on the edge: no Node APIs.

// KEEP IN SYNC with config.matcher below and the keys of ROUTE_ACCESS in
// lib/roles.ts. (matcher must be a static literal, so it cannot be derived.)
const PROTECTED_PREFIXES = [
  "/command-center",
  "/situational-awareness",
  "/reports",
  "/dispatch",
  "/routes",
  "/fleet",
  "/staff",
  "/shipments",
  "/trips",
  "/bridges",
  "/my-trip",
];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const isProtected = PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!isProtected) return NextResponse.next();

  const role = req.cookies.get(ROLE_COOKIE)?.value ?? null;

  if (!role) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (!canAccess(role, pathname)) {
    return NextResponse.redirect(new URL(homePathForRole(role), req.url));
  }

  return NextResponse.next();
}

// KEEP IN SYNC with PROTECTED_PREFIXES above.
export const config = {
  matcher: [
    "/command-center/:path*",
    "/situational-awareness/:path*",
    "/reports/:path*",
    "/dispatch/:path*",
    "/routes/:path*",
    "/fleet/:path*",
    "/staff/:path*",
    "/shipments/:path*",
    "/trips/:path*",
    "/bridges/:path*",
    "/my-trip/:path*",
  ],
};
