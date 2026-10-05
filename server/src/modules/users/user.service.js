import argon2 from "argon2";

import { AppError } from "../../shared/errors/app.error.js";
import { logger } from "../../config/logger.js";
import * as repo from "./user.repository.js";

const ARGON2_OPTS = { type: argon2.argon2id };

// Only these roles can look at someone else's profile at all. A citizen or
// driver querying another user's id is refused outright, not just scoped —
// "scope" only means something for officer-type roles.
const OFFICER_ROLES = ["admin", "state_officer", "district_officer"];

// Reused by field-reports/incidents later: turns a Prisma `where` into a
// district-restricted one, unless the caller is state-wide.
export function applyScope(where, scope) {
  if (scope?.districtId == null) return where; // admin/state_officer → unrestricted
  return { ...where, district_id: scope.districtId };
}

function canViewOther(requester, targetUser, scope) {
  if (!OFFICER_ROLES.includes(requester.role)) return false;
  if (scope?.districtId == null) return true; // state-wide
  return targetUser.district_id === scope.districtId;
}

export async function list({ page, limit }, scope) {
  const { rows, total } = await repo.list({ page, limit, districtId: scope.districtId });
  return { rows, total };
}

export async function getById(targetUserId, requester, scope) {
  const user = await repo.findById(targetUserId);
  if (!user) throw AppError.notFound("User not found");

  if (user.user_id !== requester.id && !canViewOther(requester, user, scope)) {
    throw AppError.forbidden("Not permitted to view this user");
  }
  return user;
}

// Admin-only creation of driver / district_officer accounts — the only two
// roles that have no self-registration path (POST /auth/register hardcodes
// "citizen"). Mirrors auth.service.js#register's conflict check and hashing.
export async function create(dto) {
  if (dto.phone) {
    const existing = await repo.findByPhoneOrEmail(dto.phone);
    if (existing) throw AppError.conflict("Phone already registered");
  }
  if (dto.email) {
    const existing = await repo.findByPhoneOrEmail(dto.email);
    if (existing) throw AppError.conflict("Email already registered");
  }

  const password_hash = await argon2.hash(dto.password, ARGON2_OPTS);
  return repo.create({
    name: dto.name,
    phone: dto.phone,
    email: dto.email,
    password_hash,
    role: dto.role,
    district_id: dto.district_id,
  });
}

export async function updateProfile(targetUserId, data, requester) {
  const isSelf = targetUserId === requester.id;
  const isAdmin = requester.role === "admin";
  if (!isSelf && !isAdmin) {
    throw AppError.forbidden("Not permitted to edit this user");
  }

  const existing = await repo.findById(targetUserId);
  if (!existing) throw AppError.notFound("User not found");

  // The route validates every PATCH /:id against the same (admin-shaped)
  // schema regardless of caller, since we don't know who's calling until
  // here — so `district_id` can structurally be present in a self-edit
  // body. This is the actual enforcement, not a backstop.
  if (!isAdmin && "district_id" in data) {
    throw AppError.forbidden("Only an admin can change district");
  }

  return repo.update(targetUserId, data);
}

export async function updateRole(targetUserId, role, requester) {
  const existing = await repo.findById(targetUserId);
  if (!existing) throw AppError.notFound("User not found");

  const updated = await repo.updateRole(targetUserId, role);
  // No audit_log table exists yet (PLAN_RECONCILIATION.md §6) — this is a
  // stand-in until one does. Do not treat this as the real audit trail.
  logger.warn(
    { actorId: requester.id, targetUserId, fromRole: existing.role, toRole: role },
    "role changed",
  );
  return updated;
}

export async function getReliability(targetUserId, requester, scope) {
  const user = await getById(targetUserId, requester, scope); // reuses the same access check
  const alpha = Number(user.reliability_alpha);
  const beta = Number(user.reliability_beta);
  return {
    user_id: user.user_id,
    reliability: alpha / (alpha + beta),
    reports_confirmed: user.reports_confirmed,
    reports_rejected: user.reports_rejected,
  };
}

export async function deleteUser(targetUserId, requester) {
  const target = await repo.findById(targetUserId);
  if (!target) throw AppError.notFound("User not found");
  if (target.user_id === requester.id) throw AppError.conflict("You can't delete your own account");
  if (target.role === "admin") throw AppError.forbidden("Admin accounts can't be deleted here");
  const trips_removed = await repo.hardDelete(targetUserId);
  return { deleted: true, trips_removed };
}
