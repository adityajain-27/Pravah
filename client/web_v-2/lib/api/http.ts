"use client";

import { API_BASE_URL } from "@/lib/config";
import { useAuthStore } from "@/store/authStore";
import { refreshSession } from "./refresh";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const token = useAuthStore.getState().accessToken;

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });

  // Some endpoints (public disruptions/roads reads) return real payloads
  // with no auth at all — 204s and non-JSON never hit this path today, but
  // guard anyway rather than throwing on an empty body.
  const payload = await res.json().catch(() => null);

  // Retry once on ANY 401, not just TOKEN_EXPIRED: a request that fires
  // before authStore#bootstrap has resolved goes out with no token at all
  // and comes back "Bearer token required" (TOKEN_INVALID-shaped), which
  // deserves the same "try a refresh, then retry" treatment as an actually
  // expired token — the caller shouldn't have to know which case it hit.
  // refreshSession() is shared with bootstrap() specifically so this can
  // never race a second, independent refresh call against the rotating
  // refresh token (see lib/api/refresh.ts).
  if (res.status === 401 && !retried) {
    // `token` is passed so refreshSession() can tell "a sibling tab already
    // rotated" from "the token in the store is the dead one I just used".
    const refreshed = await refreshSession(token);
    if (refreshed) return request<T>(path, init, true);
    // Refresh failed — the refresh cookie is gone, expired, or was revoked.
    // Drop the session so route guards and the nav stop showing a logged-in
    // user, then fall through and throw the original 401.
    useAuthStore.setState({ status: "unauthenticated", user: null, accessToken: null });
  }

  if (!res.ok || payload?.ok === false) {
    throw new ApiError(
      res.status,
      payload?.error?.code ?? "UNKNOWN",
      payload?.error?.message ?? `Request failed: ${res.status}`,
      payload?.error?.details,
    );
  }

  return (payload?.data ?? payload) as T;
}

/** Same shape, but also returns the `meta` block (page/limit/total/pages) from paginated() responses. */
async function requestPaginated<T>(
  path: string,
  init: RequestInit = {},
  retried = false,
): Promise<{ data: T; meta: { page: number; limit: number; total: number; pages: number; hasNext: boolean } }> {
  const token = useAuthStore.getState().accessToken;
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  const payload = await res.json().catch(() => null);

  if (res.status === 401 && !retried) {
    const refreshed = await refreshSession(token);
    if (refreshed) return requestPaginated<T>(path, init, true);
    useAuthStore.setState({ status: "unauthenticated", user: null, accessToken: null });
  }

  if (!res.ok || payload?.ok === false) {
    throw new ApiError(res.status, payload?.error?.code ?? "UNKNOWN", payload?.error?.message ?? "Request failed");
  }
  return { data: payload.data as T, meta: payload.meta };
}

export const http = {
  get: <T>(path: string, init?: RequestInit) => request<T>(path, init),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body: body ? JSON.stringify(body) : undefined }),
  del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  paginated: <T>(path: string) => requestPaginated<T>(path),
};