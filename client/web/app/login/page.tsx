"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import { homePathForRole } from "@/lib/roles";

type Mode = "password" | "otp";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next");

  const login = useAuthStore((s) => s.login);
  const requestOtp = useAuthStore((s) => s.requestOtp);
  const verifyOtp = useAuthStore((s) => s.verifyOtp);
  const authError = useAuthStore((s) => s.error);
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);

  // If the user is already authenticated (e.g. they pressed Back after login),
  // send them to their dashboard immediately — no need to log in again.
  useEffect(() => {
    if (status === "authenticated" && user) {
      router.replace(next || homePathForRole(user.role));
    }
  }, [status, user, next, router]);

  const [mode, setMode] = useState<Mode>("password");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // After successful login, use replace() so the login page is removed from
  // the history stack — pressing Back from the dashboard won't return here.
  const goHome = (role: string) => router.replace(next || homePathForRole(role));

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setBusy(true);
    try {
      const user = await login(identifier, password);
      goHome(user.role);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  const sendOtp = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setBusy(true);
    try {
      await requestOtp(identifier);
      setOtpSent(true);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Could not send code");
    } finally {
      setBusy(false);
    }
  };

  const submitOtp = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setBusy(true);
    try {
      const user = await verifyOtp(identifier, otp);
      goHome(user.role);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Invalid or expired code");
    } finally {
      setBusy(false);
    }
  };

  const error = localError ?? authError;

  return (
    <div className="bg-command flex min-h-dvh items-center justify-center px-4">
      <div className="glass-panel-light w-full max-w-[380px] rounded-2xl p-7">
        <div className="mb-6 flex items-center gap-2">
          <svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden>
            <path d="M2 20c3-4 6-6 9-6s5.5 3 8.5 3 5-2.5 8.5-3" stroke="#0F9C86" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M4 14c3-5 6.5-8 10-8s6 3.5 9 3.5 4.5-1.8 6-3.5" stroke="#0B1F1B" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
          <span className="text-[16px] font-bold tracking-tight text-neutral-900">PRAVAH</span>
        </div>

        <h1 className="text-[18px] font-semibold text-neutral-900">Central Authority Console</h1>
        <p className="mt-1 text-[13px] text-neutral-500">
          Sign in with the credentials issued to your account. There is no self-registration —
          accounts are created by an administrator.
        </p>

        <div className="mt-5 flex gap-1 rounded-full bg-neutral-100 p-1 text-[12.5px] font-medium">
          <button
            type="button"
            onClick={() => { setMode("password"); setLocalError(null); }}
            className={`flex-1 rounded-full py-1.5 transition-colors ${mode === "password" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"}`}
          >
            Password
          </button>
          <button
            type="button"
            onClick={() => { setMode("otp"); setLocalError(null); }}
            className={`flex-1 rounded-full py-1.5 transition-colors ${mode === "otp" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"}`}
          >
            One-time code
          </button>
        </div>

        {mode === "password" ? (
          <form onSubmit={submitPassword} className="mt-5 flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-[12.5px] font-medium text-neutral-600">
              Email or phone
              <input
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3 py-2.5 text-[13.5px] text-neutral-900 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
                autoComplete="username"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12.5px] font-medium text-neutral-600">
              Password
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3 py-2.5 text-[13.5px] text-neutral-900 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
                autoComplete="current-password"
              />
            </label>
            {error && <p className="text-[12px] text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={busy || status === "loading"}
              className="mt-1 rounded-full bg-teal-600 px-4 py-2.5 text-[13.5px] font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
        ) : (
          <form onSubmit={otpSent ? submitOtp : sendOtp} className="mt-5 flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-[12.5px] font-medium text-neutral-600">
              Email or phone
              <input
                required
                disabled={otpSent}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="rounded-xl border border-neutral-200 px-3 py-2.5 text-[13.5px] text-neutral-900 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100 disabled:bg-neutral-50 disabled:text-neutral-400"
                autoComplete="username"
              />
            </label>
            {otpSent && (
              <label className="flex flex-col gap-1 text-[12.5px] font-medium text-neutral-600">
                6-digit code
                <input
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  className="rounded-xl border border-neutral-200 px-3 py-2.5 text-center text-[16px] tracking-[0.4em] text-neutral-900 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
                  autoComplete="one-time-code"
                />
              </label>
            )}
            {error && <p className="text-[12px] text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={busy || status === "loading"}
              className="mt-1 rounded-full bg-teal-600 px-4 py-2.5 text-[13.5px] font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? "Please wait…" : otpSent ? "Verify & sign in" : "Send code"}
            </button>
            {otpSent && (
              <button
                type="button"
                onClick={() => { setOtpSent(false); setOtp(""); }}
                className="text-[12px] font-medium text-neutral-400 hover:text-neutral-700"
              >
                Use a different email or phone
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
