
"use client";

import type { AuthUser } from "@/lib/types/auth";
import { useAuthStore } from "@/store/authStore";

type RefreshResponse = {
  ok: boolean;
  data?: {
    access_token: string;
    user: AuthUser;
  };
};

let refreshPromise: Promise<boolean> | null = null;

async function performRefresh(): Promise<boolean> {
  try {
    const response = await fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
      cache: "no-store",
    });

    const payload = (await response.json().catch(() => null)) as RefreshResponse | null;

    if (!response.ok || !payload?.ok || !payload.data?.access_token || !payload.data.user) {
      useAuthStore.getState()._setSession("", null as never);
      return false;
    }

    useAuthStore.getState()._setSession(
      payload.data.access_token,
      payload.data.user,
    );

    return true;
  } catch {
    return false;
  }
}

export function refreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = performRefresh().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}