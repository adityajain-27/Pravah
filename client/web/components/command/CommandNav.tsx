"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useDashboardStore, type ConnectionStatus } from "@/store/dashboardStore";
import { useAuthStore } from "@/store/authStore";
import { NotificationBell } from "@/components/command/NotificationBell";
import { ROLE_LABEL, homePathForRole } from "@/lib/roles";

const SECTIONS = [
  { href: "/command-center", label: "Command Center" },
  { href: "/situational-awareness", label: "Situation" },
  { href: "/reports", label: "Verification queue" },
  { href: "/dispatch", label: "Dispatch" },
  { href: "/routes", label: "Route planner" },
  { href: "/fleet", label: "Fleet" },
  { href: "/staff", label: "Staff" },
  { href: "/shipments", label: "Shipments" },
];

// The realtime link being up is the *expected* state — it shouldn't shout.
// Live: a quiet radar-ping dot, label only on hover. Connecting/Offline:
// an actual colored chip, because that's the state someone needs to notice.
function ConnectionSignal({ status }: { status: ConnectionStatus }) {
  if (status === "live") {
    return (
      <span
        title="Live — realtime feed connected"
        className="relative flex h-7 w-7 shrink-0 items-center justify-center"
      >
        <span className="signal-ping absolute h-2 w-2 rounded-full bg-teal-500" />
        <span className="relative h-2 w-2 rounded-full bg-teal-500" />
      </span>
    );
  }

  const isConnecting = status === "connecting";
  return (
    <span
      className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset ${
        isConnecting
          ? "bg-amber-50 text-amber-700 ring-amber-200"
          : "bg-red-50 text-red-700 ring-red-200"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${isConnecting ? "bg-amber-500 pulse-dot" : "bg-red-500"}`}
      />
      {isConnecting ? " " : " "}
    </span>
  );
}

// One toast per finished reroute batch (ws.emitter.js#emitRerouteBatchComplete)
// — logging a disruption or an auto-reroute no longer blocks on this, so
// this is how an officer finds out it actually happened. Auto-dismisses;
// summarizes rather than listing every truck, since the per-trip detail
// already lives on that trip's route panel.
function RerouteToasts() {
  const toasts = useDashboardStore((s) => s.rerouteToasts);
  const dismiss = useDashboardStore((s) => s.dismissRerouteToast);

  useEffect(() => {
    const timers = toasts.map((t) => setTimeout(() => dismiss(t.id), 8000));
    return () => timers.forEach(clearTimeout);
  }, [toasts, dismiss]);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-[3000] flex -translate-x-1/2 flex-col gap-2">
      {toasts.map(({ id, result }) => {
        const failed = result.rerouted_trucks.filter((t) => t.status === "failed");
        return (
          <div
            key={id}
            className="pointer-events-auto flex items-center gap-3 rounded-full bg-neutral-900/95 px-4 py-2.5 text-[12.5px] text-white shadow-xl backdrop-blur-xs"
          >
            <span>
              Disruption #{result.disruption_id}:{" "}
              <span className="font-semibold">
                {result.rerouted_trucks_count} of {result.total_trucks_evaluated} truck
                {result.total_trucks_evaluated === 1 ? "" : "s"}
              </span>{" "}
              rerouted
              {failed.length > 0 && (
                <span className="text-amber-300"> · {failed.length} failed</span>
              )}
            </span>
            <button
              onClick={() => dismiss(id)}
              className="rounded-full p-0.5 text-neutral-400 hover:bg-white/10 hover:text-white"
              aria-label="Dismiss"
            >
              ✕
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function CommandNav() {
  const status = useDashboardStore((s) => s.connectionStatus);
  const user = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const logout = useAuthStore((s) => s.logout);
  const pathname = usePathname();
  const router = useRouter();

  // authStore never restores the session on its own — bootstrap() exists
  // precisely for this (it re-derives user + access token from the
  // httpOnly refresh cookie, per the comment in store/authStore.ts) but
  // nothing in the app was calling it. Without this, `user` stayed null
  // after every hard refresh/direct nav, which is why the avatar showed
  // the "?" fallback and Sign out had no real session to act on.
  useEffect(() => {
    if (authStatus === "idle") {
      bootstrap();
    }
  }, [authStatus, bootstrap]);

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <header className="relative z-50 border-b border-neutral-200/70 bg-white/85 backdrop-blur-md">
      <RerouteToasts />
      <div className="flex items-center justify-between px-6 py-3.5 lg:px-8">
        <div className="flex items-center gap-8">
          {/* Was Link href="/" — that sent people out of the console and onto
              the public marketing site. The dashboard logo should keep you
              inside the app, at the home for your role. */}
          <Link href={homePathForRole(user?.role)} className="flex items-center gap-2">
            <svg width="22" height="22" viewBox="0 0 32 32" fill="none" aria-hidden>
              <path d="M2 20c3-4 6-6 9-6s5.5 3 8.5 3 5-2.5 8.5-3" stroke="#0F9C86" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M4 14c3-5 6.5-8 10-8s6 3.5 9 3.5 4.5-1.8 6-3.5" stroke="#0B1F1B" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
            <span className="text-[15px] font-bold tracking-tight text-neutral-900">PRAVAH</span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex">
            {SECTIONS.map((s) => {
              const active = pathname === s.href;
              return (
                <Link
                  key={s.href}
                  href={s.href}
                  className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                    active ? "bg-teal-50 text-teal-700" : "text-neutral-500 hover:text-neutral-900"
                  }`}
                >
                  {s.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <NotificationBell />
          <ConnectionSignal status={status} />
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-600 text-[12px] font-semibold text-white">
              {(user?.name ?? "?").slice(0, 2).toUpperCase()}
            </span>
            <div className="hidden leading-tight sm:block">
              <div className="text-[12.5px] font-medium text-neutral-900">{user?.name ?? "—"}</div>
              <div className="text-[11px] text-neutral-400">{user ? ROLE_LABEL[user.role] : ""}</div>
            </div>
            <button
              onClick={handleLogout}
              className="ml-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}