import { apiClient } from './api';
import * as SecureStore from 'expo-secure-store';

// ── Types matching backend schema ──────────────────────────────
export interface User {
  user_id: string;
  name: string;
  email?: string;
  phone?: string;
  role: 'admin' | 'state_officer' | 'district_officer' | 'pwd_engineer' | 'logistician' | 'driver' | 'citizen';
  district_id?: number;
  preferred_language?: string;
}

export interface AuthTokens {
  access_token: string;
  refresh_token: string;
}

// ── Login: POST /auth/login ────────────────────────────────────
export async function login(identifier: string, password: string): Promise<{ user: User; tokens: AuthTokens }> {
  const { data } = await apiClient.post('/auth/login', { identifier, password });
  const result = data?.data;
  if (result?.access_token) {
    await SecureStore.setItemAsync('accessToken', result.access_token);
    await SecureStore.setItemAsync('refreshToken', result.refresh_token);
    await SecureStore.setItemAsync('userRole', result.user?.role || 'driver');
  }
  return { user: result.user, tokens: result };
}

// ── Register: POST /auth/register ──────────────────────────────
export async function register(name: string, password: string, identifier: string, preferred_language?: string) {
  const body: any = { name, password, preferred_language };
  if (identifier.includes('@')) body.email = identifier;
  else body.phone = identifier;
  const { data } = await apiClient.post('/auth/register', body);
  return data?.data;
}

// ── Forgot password: POST /auth/password/forgot ────────────────
export async function forgotPassword(identifier: string) {
  const { data } = await apiClient.post('/auth/password/forgot', { identifier });
  return data?.data;
}

// ── Reset password: POST /auth/password/reset ──────────────────
export async function resetPassword(identifier: string, otp: string, new_password: string) {
  const { data } = await apiClient.post('/auth/password/reset', { identifier, otp, new_password });
  return data?.data;
}

// ── Get me: GET /auth/me ───────────────────────────────────────
export async function getMe(): Promise<User | null> {
  try {
    const { data } = await apiClient.get('/auth/me');
    return data?.data ?? null;
  } catch { return null; }
}

// ── Get reliability: GET /users/:id/reliability ────────────────
// Shape is user.service.js#getReliability: `reliability` is the Beta-mean
// alpha/(alpha+beta) already computed server-side, 0..1 — not a percentage.
export interface Reliability {
  user_id: string;
  reliability: number;
  reports_confirmed: number;
  reports_rejected: number;
}

export async function getReliability(userId: string): Promise<Reliability | null> {
  try {
    const { data } = await apiClient.get(`/users/${userId}/reliability`);
    return data?.data ?? null;
  } catch { return null; }
}

// ── Logout: POST /auth/logout ──────────────────────────────────
export async function logout(): Promise<void> {
  try {
    const rt = await SecureStore.getItemAsync('refreshToken');
    if (rt) await apiClient.post('/auth/logout', { refresh_token: rt });
  } catch {}
  await SecureStore.deleteItemAsync('accessToken');
  await SecureStore.deleteItemAsync('refreshToken');
  await SecureStore.deleteItemAsync('userRole');
}

// ── Quick check ────────────────────────────────────────────────
export async function getStoredRole(): Promise<string | null> {
  try { return await SecureStore.getItemAsync('userRole'); }
  catch { return null; }
}

export async function hasStoredToken(): Promise<boolean> {
  try { return !!(await SecureStore.getItemAsync('accessToken')); }
  catch { return false; }
}
