// Mirrors `enum UserRoleType` in server/src/prisma/schema.prisma exactly.
// If that enum changes, this file must change with it — nothing here is
// invented, it's the same seven roles the backend already enforces via
// requireRole(...) on every protected route.
//
// This file is also the single source for the role -> route map used by
// middleware.ts (edge: keep it free of Node APIs) and the nav rail.

import type { IconSvgElement } from "@hugeicons/react";
import {
  DashboardSquare01Icon,
  Satellite01Icon,
  File01Icon,
  ShippingTruck01Icon,
  Package01Icon,
  TruckIcon,
  RouteIcon,
  UserGroupIcon,
  BridgeIcon,
  Navigation01Icon,
  Location01Icon,
} from "@hugeicons/core-free-icons";

export type Role =
  | "admin"
  | "state_officer"
  | "district_officer"
  | "pwd_engineer"
  | "logistician"
  | "driver"
  | "citizen";

// Central Authority Console: state-wide oversight + district-level command.
// Matches the role sets already used server-side for verification/write
// access (e.g. incidents.routes.js#DISRUPTION_MANAGERS, field-report.routes.js#REPORT_VERIFIERS).
export const CENTRAL_AUTHORITY_ROLES: Role[] = ["admin", "state_officer", "district_officer"];

// Field Officer Portal: people executing on the ground — engineers rating
// infrastructure, logisticians dispatching, drivers running trips.
export const FIELD_ROLES: Role[] = ["pwd_engineer", "logistician", "driver"];

export function isCentralAuthority(role: Role | string | undefined | null): boolean {
  return !!role && (CENTRAL_AUTHORITY_ROLES as string[]).includes(role);
}

export function isFieldRole(role: Role | string | undefined | null): boolean {
  return !!role && (FIELD_ROLES as string[]).includes(role);
}

/** Where a freshly-logged-in user of this role should land. */
export function homePathForRole(role: Role | string | undefined | null): string {
  switch (role) {
    case "admin":
    case "state_officer":
    case "district_officer":
    case "pwd_engineer":
      return "/command-center";
    case "logistician":
      return "/dispatch";
    case "driver":
      return "/my-trip";
    case "citizen":
      return "/live-map";
    default:
      return "/";
  }
}

const OPERATOR: Role[] = ["admin", "state_officer", "district_officer"];

/**
 * Route prefix -> roles allowed. Any path NOT under one of these prefixes is
 * public (/, /login, /live-map, /disruptions/[id] which the API serves
 * unauthenticated). middleware.ts PROTECTED_PREFIXES must list the same keys.
 */
export const ROUTE_ACCESS: Record<string, Role[]> = {
  "/command-center": [...OPERATOR, "pwd_engineer", "logistician"],
  "/situational-awareness": [...OPERATOR, "pwd_engineer"],
  "/reports": OPERATOR,
  "/dispatch": [...OPERATOR, "logistician"],
  "/shipments": [...OPERATOR, "logistician"],
  "/fleet": [...OPERATOR, "logistician"],
  "/routes": [...OPERATOR, "logistician"],
  "/trips": [...OPERATOR, "logistician", "driver"],
  "/staff": ["admin", "state_officer"],
  "/bridges": ["admin", "state_officer", "pwd_engineer"],
  "/my-trip": ["driver"],
};

function prefixOf(pathname: string): string | undefined {
  return Object.keys(ROUTE_ACCESS).find((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function isProtectedPath(pathname: string): boolean {
  return prefixOf(pathname) !== undefined;
}

/** Public paths are accessible to everyone (incl. null); protected ones need a listed role. */
export function canAccess(role: Role | string | null | undefined, pathname: string): boolean {
  const prefix = prefixOf(pathname);
  if (!prefix) return true;
  return !!role && (ROUTE_ACCESS[prefix] as string[]).includes(role);
}

/** `labelKey` is a key in the `common` i18n namespace. */
export type NavItem = { href: string; labelKey: string; icon: IconSvgElement };

const NAV: NavItem[] = [
  { href: "/command-center", labelKey: "nav.commandCenter", icon: DashboardSquare01Icon },
  { href: "/situational-awareness", labelKey: "nav.situationalAwareness", icon: Satellite01Icon },
  { href: "/reports", labelKey: "nav.reports", icon: File01Icon },
  { href: "/dispatch", labelKey: "nav.dispatch", icon: ShippingTruck01Icon },
  { href: "/shipments", labelKey: "nav.shipments", icon: Package01Icon },
  { href: "/fleet", labelKey: "nav.fleet", icon: TruckIcon },
  { href: "/routes", labelKey: "nav.routes", icon: RouteIcon },
  { href: "/bridges", labelKey: "nav.bridges", icon: BridgeIcon },
  { href: "/staff", labelKey: "nav.staff", icon: UserGroupIcon },
  { href: "/my-trip", labelKey: "nav.myTrip", icon: Navigation01Icon },
];

const CITIZEN_NAV: NavItem[] = [{ href: "/live-map", labelKey: "nav.liveMap", icon: Location01Icon }];

export function navForRole(role: Role | string | null | undefined): NavItem[] {
  if (role === "citizen") return CITIZEN_NAV;
  return NAV.filter((n) => canAccess(role, n.href));
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrator",
  state_officer: "State Officer",
  district_officer: "District Officer",
  pwd_engineer: "PWD Engineer",
  logistician: "Logistician",
  driver: "Driver",
  citizen: "Citizen",
};

export const ROLE_PORTAL_LABEL: Record<Role, string> = {
  admin: "Central Authority Console",
  state_officer: "Central Authority Console",
  district_officer: "Central Authority Console",
  pwd_engineer: "Field Officer Portal",
  logistician: "Field Officer Portal",
  driver: "Field Officer Portal",
  citizen: "PRAVAH",
};

// ---------------------------------------------------------------------------
// Action role lists. Each mirrors a requireRole(...) list in
// server/src/modules/*/*.routes.js; the server wins on conflict.
// ---------------------------------------------------------------------------
/** predictions/prediction.routes.js POST /refresh */
export const PREDICTION_REFRESH_ROLES: readonly Role[] = ["admin"];
/** incidents.routes.js DISRUPTION_MANAGERS */
export const DISRUPTION_EDIT_ROLES: readonly Role[] = ["admin", "state_officer", "district_officer", "pwd_engineer"];
/** roads/road.routes.js STATE_WRITERS */
export const SEGMENT_EDIT_ROLES: readonly Role[] = ["admin", "state_officer", "district_officer", "pwd_engineer"];
/** bridges/bridge.routes.js RATING_WRITERS */
export const BRIDGE_EDIT_ROLES: readonly Role[] = ["admin", "state_officer", "district_officer", "pwd_engineer"];
/** field-report.routes.js REPORT_VERIFIERS */
export const FIELD_REPORT_REVIEW_ROLES: readonly Role[] = ["admin", "state_officer", "district_officer"];
/** shipment.routes.js SHIPMENT_MANAGERS */
export const SHIPMENT_CREATE_ROLES: readonly Role[] = ["logistician", "district_officer", "admin"];
/** vehicle.routes.js FLEET_MANAGERS */
export const VEHICLE_CREATE_ROLES: readonly Role[] = ["admin", "logistician"];
/** deliveries.routes.js TRIP_CREATORS */
export const TRIP_ASSIGN_ROLES: readonly Role[] = ["logistician", "district_officer", "admin"];
/** deliveries.routes.js TRIP_VIEWERS */
export const TRIP_VIEW_ROLES: readonly Role[] = ["admin", "state_officer", "district_officer", "pwd_engineer", "logistician"];
/** user.routes.js GET / */
export const USER_LIST_ROLES: readonly Role[] = ["admin", "state_officer", "district_officer"];
/** user.validation.js createSchema role enum (POST /users is admin-only) */
export const STAFF_CREATABLE_ROLES = ["driver", "district_officer"] as const;
