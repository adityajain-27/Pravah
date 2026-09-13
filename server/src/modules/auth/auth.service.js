import crypto from "node:crypto";
import argon2 from "argon2";
import jwt from "jsonwebtoken";

import { env, isProd } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { AppError } from "../../shared/errors/app.error.js";
import { sendEmail, buildOtpEmail } from "../../integrations/email/email.client.js";
import * as repo from "./auth.repository.js";

const ARGON2_OPTS = { type: argon2.argon2id };

const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

function signAccessToken(user) {
  return jwt.sign(
    { sub: user.user_id, role: user.role, district_id: user.district_id },
    env.JWT_SECRET,
    { algorithm: "HS256", issuer: "pravah", expiresIn: env.ACCESS_TOKEN_TTL },
  );
}

async function issueTokenPair(user, { device_info } = {}) {
  const access_token = signAccessToken(user);

  const raw = crypto.randomBytes(32).toString("base64url");
  const expires_at = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  await repo.createRefreshToken({
    user_id: user.user_id,
    token_hash: sha256(raw),
    expires_at,
    device_info,
  });

  return { access_token, refresh_token: raw, user: toPublicUser(user) };
}

function toPublicUser(user) {
  const { password_hash, otp_code_hash, ...rest } = user;
  return rest;
}

export async function register(dto) {
  if (dto.phone) {
    const existing = await repo.findByPhoneOrEmail(dto.phone);
    if (existing) throw AppError.conflict("Phone already registered");
  }
  if (dto.email) {
    const existing = await repo.findByPhoneOrEmail(dto.email);
    if (existing) throw AppError.conflict("Email already registered");
  }

  const password_hash = await argon2.hash(dto.password, ARGON2_OPTS);
  const user = await repo.createUser({
    name: dto.name,
    phone: dto.phone,
    email: dto.email,
    password_hash,
    preferred_language: dto.preferred_language,
    district_id: dto.district_id,
    role: "citizen", // self-registration can never choose a role
  });

  return issueTokenPair(user);
}

export async function login({ identifier, password }) {
  const user = await repo.findByPhoneOrEmail(identifier);
  // Same error for "no such user" and "wrong password" — a distinct message
  // for "not found" turns login into an account-enumeration oracle.
  if (!user || !user.password_hash) throw AppError.unauthorized("Invalid credentials");

  const valid = await argon2.verify(user.password_hash, password);
  if (!valid) throw AppError.unauthorized("Invalid credentials");

  await repo.touchLastSeen(user.user_id);
  return issueTokenPair(user);
}

export async function requestOtp({ identifier }, purpose = "login") {
  const user = await repo.findByPhoneOrEmail(identifier);
  // Return {sent:true} whether or not the user exists — same anti-enumeration
  // reasoning as login.
  if (user) {
    const otp = crypto.randomInt(100000, 1000000).toString();
    const otp_code_hash = await argon2.hash(otp, ARGON2_OPTS);
    await repo.setOtp(user.user_id, {
      otp_code_hash,
      otp_expires_at: new Date(Date.now() + 5 * 60_000),
    });
    // Dev-only convenience so you can log in without waiting on email.
    // MUST stay behind !isProd: logger.js runs at level "info" in
    // production, so an unguarded logger.info here puts a working
    // credential in the container logs — anyone who can read them can log
    // in as any user. Brevo delivers the real OTP below.
    if (!isProd) logger.info(`OTP for ${identifier}: ${otp}`);

    if (user.email) {
      const { subject, html } = buildOtpEmail({ otp, purpose });
      const delivered = await sendEmail({ to: user.email, subject, html });
      if (!delivered) logger.warn({ userId: user.user_id }, "OTP email failed to send");
    }
  }
  return { sent: true };
}

// Shared by OTP-login and password-reset: same mechanism (check the hash,
// check the expiry), different intent afterward — this only returns the
// user, it never decides what happens next.
async function verifyOtpAndGetUser(identifier, otp) {
  const user = await repo.findByPhoneOrEmail(identifier);
  if (!user || !user.otp_code_hash || !user.otp_expires_at) {
    throw new AppError(400, "OTP_INVALID", "No OTP pending for this identifier");
  }
  if (user.otp_expires_at < new Date()) {
    throw new AppError(400, "OTP_EXPIRED", "OTP has expired");
  }
  const valid = await argon2.verify(user.otp_code_hash, otp);
  if (!valid) throw new AppError(400, "OTP_INVALID", "Incorrect OTP");
  return user;
}

export async function verifyOtp({ identifier, otp }) {
  const user = await verifyOtpAndGetUser(identifier, otp);
  const verified = await repo.clearOtpAndVerify(user.user_id);
  return issueTokenPair(verified);
}

// Forgot-password step 1: same anti-enumeration behaviour as requestOtp —
// always {sent:true}. Deliberately not merged with requestOtp: today the
// generation logic is identical, but forgot-password will likely want a
// different SMS/email template later, and a shared name would blur the two
// distinct intents (login vs. recovery) at the call site.
export async function forgotPassword({ identifier }) {
  return requestOtp({ identifier }, "password_reset");
}

// Forgot-password step 2: OTP proves identity, then the password changes.
// Deliberately does NOT log the user in — every existing session is killed
// and they must log in fresh with the new password. If an attacker had
// stolen the account, this is the moment their session dies too.
export async function resetPassword({ identifier, otp, new_password }) {
  const user = await verifyOtpAndGetUser(identifier, otp);
  const password_hash = await argon2.hash(new_password, ARGON2_OPTS);
  await repo.resetPassword(user.user_id, password_hash);
  await repo.revokeAllForUser(user.user_id);
  return { reset: true };
}

export async function refresh({ refresh_token }) {
  const hash = sha256(refresh_token);
  const row = await repo.findTokenByHash(hash);
  if (!row) throw AppError.unauthorized("Invalid refresh token");

  if (row.revoked_at) {
    // A revoked token was replayed. Either it was stolen and the thief is
    // using it, or a legitimate client double-submitted — we can't tell, so
    // assume theft and kill every session for this user.
    await repo.revokeAllForUser(row.user_id);
    logger.warn({ userId: row.user_id }, "refresh token reuse — all sessions revoked");
    throw new AppError(401, "TOKEN_REUSED", "Session revoked, please log in again");
  }
  if (row.expires_at < new Date()) {
    throw new AppError(401, "TOKEN_EXPIRED", "Refresh token expired");
  }

  // Atomic claim closes the race where two concurrent requests presenting
  // the same token both pass the checks above and both mint a new pair.
  const claimed = await repo.claimTokenForRotation(row.token_id);
  if (!claimed) {
    await repo.revokeAllForUser(row.user_id);
    throw new AppError(401, "TOKEN_REUSED", "Session revoked, please log in again");
  }

  return issueTokenPair(row.user, { device_info: row.device_info });
}

export async function logout({ refresh_token }) {
  const hash = sha256(refresh_token);
  const row = await repo.findTokenByHash(hash);
  if (row && !row.revoked_at) await repo.revokeToken(row.token_id);
  return { loggedOut: true };
}

export async function logoutAll(userId) {
  await repo.revokeAllForUser(userId);
  return { loggedOut: true };
}

export async function me(userId) {
  const user = await repo.findById(userId);
  if (!user) throw AppError.notFound("User not found");
  // Prisma Decimal doesn't support arithmetic operators safely: `a + b` on
  // two Decimals string-concatenates ("2.00"+"1.00") instead of adding.
  // Convert explicitly before doing any math.
  const alpha = Number(user.reliability_alpha);
  const beta = Number(user.reliability_beta);
  const reliability = alpha / (alpha + beta);
  return { ...toPublicUser(user), reliability };
}
