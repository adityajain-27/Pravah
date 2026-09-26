import prisma from "../../config/database.js";

// Never select password_hash / otp_code_hash — this module only ever returns
// user rows to other users, so those two columns must not leave the DB.
const PUBLIC_SELECT = {
  user_id: true,
  name: true,
  phone: true,
  email: true,
  role: true,
  district_id: true,
  preferred_language: true,
  reliability_alpha: true,
  reliability_beta: true,
  reports_confirmed: true,
  reports_rejected: true,
  is_verified: true,
  fcm_token: true,
  last_seen_at: true,
  created_at: true,
};

export async function list({ page, limit, districtId }) {
  const where = districtId == null ? {} : { district_id: districtId };
  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: PUBLIC_SELECT,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { created_at: "desc" },
    }),
    prisma.user.count({ where }),
  ]);
  return { rows, total };
}

export function findById(userId) {
  return prisma.user.findUnique({ where: { user_id: userId }, select: PUBLIC_SELECT });
}

// Unscoped by design — phone/email are globally unique, so this checks
// across all districts, same as auth.repository's version for register().
export function findByPhoneOrEmail(identifier) {
  return prisma.user.findFirst({ where: { OR: [{ phone: identifier }, { email: identifier }] } });
}

export function create(data) {
  return prisma.user.create({ data, select: PUBLIC_SELECT });
}

export function update(userId, data) {
  return prisma.user.update({ where: { user_id: userId }, data, select: PUBLIC_SELECT });
}

export function updateRole(userId, role) {
  return prisma.user.update({ where: { user_id: userId }, data: { role }, select: PUBLIC_SELECT });
}
