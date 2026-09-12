"use client";

import { create } from "zustand";
import type { AuthUser } from "@/lib/types/auth";

export type AuthStatus = "idle" | "loading" | "authenticated" | "unauthenticated";

type AuthState = {
  status: AuthStatus;
  user: AuthUser | null;
  // Deliberately NOT persisted to localStorage/sessionStorage — an XSS bug
  // elsewhere in the app can't exfiltrate a token that only ever lives in
  // this in-memory store. Lost on hard refresh by design; bootstrap()
  // below re-derives it from the httpOnly refresh cookie instead.
  accessToken: string | null;
  error: string | null;

  bootstrap: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  requestOtp: (identifier: string) => Promise<void>;
  verifyOtp: (identifier: string, otp: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  /** Used by lib/api/http.ts after a silent refresh — not for app code to call directly. */
  _setSession: (accessToken: string, user: AuthUser) => void;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  status: "idle",
  user: null,
  accessToken: null,
  error: null,

  bootstrap: async () => {
    if (get().status === "authenticated" || get().status === "loading") return;
    set({ status: "loading" });
    try {
      const res = await fetch("/api/auth/refresh", { method: "POST" });
      if (!res.ok) throw new Error("no session");
      const payload = await res.json();
      set({
        status: "authenticated",
        user: payload.data.user,
        accessToken: payload.data.access_token,
        error: null,
      });
    } catch {
      set({ status: "unauthenticated", user: null, accessToken: null });
    }
  },

  login: async (identifier, password) => {
    set({ status: "loading", error: null });
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.ok) {
        throw new Error(payload?.error?.message || "Invalid credentials");
      }
      set({
        status: "authenticated",
        user: payload.data.user,
        accessToken: payload.data.access_token,
        error: null,
      });
      return payload.data.user as AuthUser;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Login failed";
      set({ status: "unauthenticated", error: message });
      throw err;
    }
  },

  requestOtp: async (identifier) => {
    const res = await fetch("/api/auth/otp/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier }),
    });
    const payload = await res.json();
    if (!res.ok || !payload.ok) {
      throw new Error(payload?.error?.message || "Could not send code");
    }
  },

  verifyOtp: async (identifier, otp) => {
    set({ status: "loading", error: null });
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, otp }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.ok) {
        throw new Error(payload?.error?.message || "Invalid or expired code");
      }
      set({
        status: "authenticated",
        user: payload.data.user,
        accessToken: payload.data.access_token,
        error: null,
      });
      return payload.data.user as AuthUser;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Verification failed";
      set({ status: "unauthenticated", error: message });
      throw err;
    }
  },

  logout: async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    set({ status: "unauthenticated", user: null, accessToken: null, error: null });
  },

  _setSession: (accessToken, user) => set({ status: "authenticated", accessToken, user }),
}));