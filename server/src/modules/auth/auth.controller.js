import * as service from "./auth.service.js";
import { ok } from "../../shared/utils/response.js";

export async function register(req, res) {
  const result = await service.register(req.body);
  res.status(201).json(ok(result));
}

export async function login(req, res) {
  const result = await service.login(req.body);
  res.json(ok(result));
}

export async function requestOtp(req, res) {
  const result = await service.requestOtp(req.body);
  res.json(ok(result));
}

export async function verifyOtp(req, res) {
  const result = await service.verifyOtp(req.body);
  res.json(ok(result));
}

export async function forgotPassword(req, res) {
  const result = await service.forgotPassword(req.body);
  res.json(ok(result));
}

export async function resetPassword(req, res) {
  const result = await service.resetPassword(req.body);
  res.json(ok(result));
}

export async function refresh(req, res) {
  const result = await service.refresh(req.body);
  res.json(ok(result));
}

export async function logout(req, res) {
  const result = await service.logout(req.body);
  res.json(ok(result));
}

export async function logoutAll(req, res) {
  const result = await service.logoutAll(req.user.id);
  res.json(ok(result));
}

export async function me(req, res) {
  const result = await service.me(req.user.id);
  res.json(ok(result));
}
