"use client";

import { API_BASE_URL } from "@/lib/config";
import { useAuthStore } from "@/store/authStore";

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

// Single-flight refresh: if five components 401 in the same tick, they
// should share one refresh call, not fire five separate rotations against
// auth.service.js#refresh (which would trip its reuse-detection and kill
// the whole session — see claimTokenForRotation in auth.repository.js).
let refreshInFlight: Promise<string | null> | null = null;

function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = fetch("/api/auth/refresh", { method: "POST" })
      .then(async (res) => {
        if (!res.ok) return null;
        const payload = await res.json();
        useAuthStore.getState()._setSession(payload.data.access_token, payload.data.user);
        return payload.data.access_token as string;
      })
      .catch(() => null)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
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

  if (res.status === 401 && !retried && payload?.error?.code === "TOKEN_EXPIRED") {
    const newToken = await refreshAccessToken();
    if (newToken) return request<T>(path, init, true);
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
  if (!res.ok || payload?.ok === false) {
    throw new ApiError(res.status, payload?.error?.code ?? "UNKNOWN", payload?.error?.message ?? "Request failed");
  }
  return { data: payload.data as T, meta: payload.meta };
}

export const http = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body: body ? JSON.stringify(body) : undefined }),
  del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  paginated: <T>(path: string) => requestPaginated<T>(path),
};