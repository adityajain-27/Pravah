// Mirrors `enum UserRoleType` in server/src/prisma/schema.prisma exactly.
// If that enum changes, this file must change with it — nothing here is
// invented, it's the same seven roles the backend already enforces via
// requireRole(...) on every protected route.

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

// "citizen" has no dedicated web portal — citizen reporting is the mobile
// app's job (client/mobile). A citizen who somehow logs into the web app
// lands on the public portal, same as a signed-out visitor.

export function isCentralAuthority(role: Role | string | undefined | null): boolean {
  return !!role && (CENTRAL_AUTHORITY_ROLES as string[]).includes(role);
}

export function isFieldRole(role: Role | string | undefined | null): boolean {
  return !!role && (FIELD_ROLES as string[]).includes(role);
}

/** Where a freshly-logged-in user of this role should land.
 * Points at the routes that actually exist in app/(dashboard) — command-center,
 * not the aspirational "/console" this function used to return before there
 * was a real dashboard to send anyone to. There is no Field Officer Portal
 * page yet (Phase 4+), so field roles land on the public site for now. */
export function homePathForRole(role: Role | string | undefined | null): string {
  if (isCentralAuthority(role)) return "/command-center";
  return "/";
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