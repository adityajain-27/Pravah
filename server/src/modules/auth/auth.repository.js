import prisma from "../../config/database.js";

export function findByPhoneOrEmail(identifier) {
  return prisma.user.findFirst({
    where: { OR: [{ phone: identifier }, { email: identifier }] },
  });
}

export function findById(userId) {
  return prisma.user.findUnique({ where: { user_id: userId } });
}

export function createUser(data) {
  return prisma.user.create({ data });
}

export function setOtp(userId, { otp_code_hash, otp_expires_at }) {
  return prisma.user.update({
    where: { user_id: userId },
    data: { otp_code_hash, otp_expires_at },
  });
}

// Single-use: clear both OTP columns once verified.
export function clearOtpAndVerify(userId) {
  return prisma.user.update({
    where: { user_id: userId },
    data: { otp_code_hash: null, otp_expires_at: null, is_verified: true },
  });
}

// One UPDATE touching all three columns — Postgres applies it atomically, so
// there's no window where the OTP is cleared but the old password is still
// active, or the new password is set but the OTP is still usable again.
export function resetPassword(userId, passwordHash) {
  return prisma.user.update({
    where: { user_id: userId },
    data: {
      password_hash: passwordHash,
      otp_code_hash: null,
      otp_expires_at: null,
    },
  });
}

export function touchLastSeen(userId) {
  return prisma.user.update({
    where: { user_id: userId },
    data: { last_seen_at: new Date() },
  });
}

export function createRefreshToken({ user_id, token_hash, expires_at, device_info }) {
  return prisma.refreshToken.create({
    data: { user_id, token_hash, expires_at, device_info },
  });
}

export function findTokenByHash(token_hash) {
  return prisma.refreshToken.findUnique({
    where: { token_hash },
    include: { user: true },
  });
}

export function revokeToken(token_id) {
  return prisma.refreshToken.update({
    where: { token_id },
    data: { revoked_at: new Date() },
  });
}

// Atomic claim: only succeeds if the row is still unrevoked. Two concurrent
// refresh requests presenting the same token race here — exactly one gets
// count === 1 and may issue a new pair; the other gets 0 and must treat the
// token as already rotated (i.e. reuse), instead of both minting a pair.
export async function claimTokenForRotation(token_id) {
  const { count } = await prisma.refreshToken.updateMany({
    where: { token_id, revoked_at: null },
    data: { revoked_at: new Date() },
  });
  return count === 1;
}

export function revokeAllForUser(user_id) {
  return prisma.refreshToken.updateMany({
    where: { user_id, revoked_at: null },
    data: { revoked_at: new Date() },
  });
}
