"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import { homePathForRole } from "@/lib/roles";
import { AuthBackdrop } from "@/components/auth/AuthBackdrop";
import { IconAlert, IconEye, IconEyeOff, IconIdBadge, IconLock } from "@/components/auth/icons";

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
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // After successful login, use replace() so the login page is removed from
  // the history stack — pressing Back from the dashboard won't return here.
  const goHome = (role: string) => router.replace(next || homePathForRole(role));

  const switchMode = (m: Mode) => {
    setMode(m);
    setLocalError(null);
  };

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
  const loading = busy || status === "loading";

  return (
    <AuthBackdrop>
      <Link
        href="/"
        className="absolute left-5 top-5 z-20 text-[12.5px] font-medium text-white/45 transition-colors hover:text-white/80 sm:left-8 sm:top-8"
      >
        ← Back to overview
      </Link>

      <div className="rise-in w-full max-w-[380px] rounded-2xl border border-white/10 bg-white/[0.045] p-7 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)] backdrop-blur-2xl">
        <div className="mb-6 flex items-center gap-2">
          <svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden>
            <path d="M2 20c3-4 6-6 9-6s5.5 3 8.5 3 5-2.5 8.5-3" stroke="#2DD4BF" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M4 14c3-5 6.5-8 10-8s6 3.5 9 3.5 4.5-1.8 6-3.5" stroke="white" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
          <span className="text-[16px] font-bold tracking-tight text-white">PRAVAH</span>
        </div>

        <div className="mb-3 flex items-center gap-3 text-[11px] font-medium tracking-[0.22em] text-teal-300/80">
          <span className="h-px w-5 bg-teal-300/40" />
          OPERATIONS ACCESS
        </div>

        <h1 className="text-[19px] font-semibold text-white">Central Authority Console</h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-white/50">
          Sign in with the credentials issued to your account. There is no
          self-registration — accounts are created by an administrator.
        </p>

        <div className="mt-6 flex gap-1 rounded-full bg-white/[0.06] p-1 text-[12.5px] font-medium">
          <button
            type="button"
            onClick={() => switchMode("password")}
            className={`flex-1 rounded-full py-2 transition-colors ${
              mode === "password" ? "bg-white text-neutral-900 shadow-sm" : "text-white/45 hover:text-white/75"
            }`}
          >
            Password
          </button>
          <button
            type="button"
            onClick={() => switchMode("otp")}
            className={`flex-1 rounded-full py-2 transition-colors ${
              mode === "otp" ? "bg-white text-neutral-900 shadow-sm" : "text-white/45 hover:text-white/75"
            }`}
          >
            One-time code
          </button>
        </div>

        {mode === "password" ? (
          <form onSubmit={submitPassword} className="mt-6 flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-[12.5px] font-medium text-white/55">
              Email or phone
              <span className="relative">
                <IconIdBadge className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30" />
                <input
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2.5 pl-10 pr-3 text-[13.5px] text-white outline-none transition-shadow placeholder:text-white/25 focus:border-teal-400/60 focus:ring-2 focus:ring-teal-400/15"
                  autoComplete="username"
                  placeholder="you@department.gov.in"
                />
              </span>
            </label>

            <label className="flex flex-col gap-1.5 text-[12.5px] font-medium text-white/55">
              Password
              <span className="relative">
                <IconLock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30" />
                <input
                  required
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2.5 pl-10 pr-10 text-[13.5px] text-white outline-none transition-shadow placeholder:text-white/25 focus:border-teal-400/60 focus:ring-2 focus:ring-teal-400/15"
                  autoComplete="current-password"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 transition-colors hover:text-white/70"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <IconEyeOff /> : <IconEye />}
                </button>
              </span>
            </label>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-400/20 bg-red-500/10 px-3 py-2.5 text-[12.5px] text-red-300">
                <IconAlert width={15} height={15} className="mt-0.5 shrink-0" />
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-1 rounded-full bg-teal-500 px-4 py-2.5 text-[13.5px] font-semibold text-neutral-950 transition-colors hover:bg-teal-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Signing in…" : "Sign in"}
            </button>
          </form>
        ) : (
          <form onSubmit={otpSent ? submitOtp : sendOtp} className="mt-6 flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-[12.5px] font-medium text-white/55">
              Email or phone
              <span className="relative">
                <IconIdBadge className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/30" />
                <input
                  required
                  disabled={otpSent}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2.5 pl-10 pr-3 text-[13.5px] text-white outline-none transition-shadow placeholder:text-white/25 focus:border-teal-400/60 focus:ring-2 focus:ring-teal-400/15 disabled:opacity-40"
                  autoComplete="username"
                  placeholder="you@department.gov.in"
                />
              </span>
            </label>

            {otpSent && (
              <label className="flex flex-col gap-1.5 text-[12.5px] font-medium text-white/55">
                6-digit code
                <input
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-center text-[17px] tracking-[0.5em] text-white outline-none transition-shadow placeholder:text-white/20 focus:border-teal-400/60 focus:ring-2 focus:ring-teal-400/15"
                  autoComplete="one-time-code"
                  placeholder="000000"
                />
              </label>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-400/20 bg-red-500/10 px-3 py-2.5 text-[12.5px] text-red-300">
                <IconAlert width={15} height={15} className="mt-0.5 shrink-0" />
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-1 rounded-full bg-teal-500 px-4 py-2.5 text-[13.5px] font-semibold text-neutral-950 transition-colors hover:bg-teal-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Please wait…" : otpSent ? "Verify & sign in" : "Send code"}
            </button>

            {otpSent && (
              <button
                type="button"
                onClick={() => { setOtpSent(false); setOtp(""); }}
                className="text-[12px] font-medium text-white/35 transition-colors hover:text-white/70"
              >
                Use a different email or phone
              </button>
            )}
          </form>
        )}

        <p className="mt-7 text-center text-[11.5px] text-white/30">
          Trouble signing in? Contact your district administrator.
        </p>
      </div>
    </AuthBackdrop>
  );
}
