"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useDashboardStore, type ConnectionStatus } from "@/store/dashboardStore";
import { useAuthStore } from "@/store/authStore";
import { NotificationBell } from "@/components/command/NotificationBell";
import { SchedulerControl } from "@/components/command/SchedulerControl";
import { ROLE_LABEL, homePathForRole } from "@/lib/roles";

// A real, ticking clock — not a static label — reinforces that this is a
// live operations console. Renders null until mounted so the server and
// client markup match (the time can't be known at SSR time).
function LiveClock() {
  const [time, setTime] = useState<string | null>(null);
  useEffect(() => {
    const tick = () =>
      setTime(new Date().toLocaleTimeString("en-IN", { hour12: false, timeZone: "Asia/Kolkata" }));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  if (!time) return null;
  return <span className="hidden font-mono text-[11px] tracking-wide text-white/50 lg:inline">{time} IST</span>;
}

const SECTIONS = [
  { href: "/command-center", label: "Command Center" },
  { href: "/situational-awareness", label: "Situation" },
  { href: "/reports", label: "Verification queue" },
  { href: "/disruptions", label: "Disruptions" },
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
          ? "bg-amber-500/15 text-amber-300 ring-amber-500/30"
          : "bg-red-500/15 text-red-300 ring-red-500/30"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${isConnecting ? "bg-amber-400 pulse-dot" : "bg-red-400"}`}
      />
      {isConnecting ? "Connecting" : "Offline"}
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
  const logout = useAuthStore((s) => s.logout);
  const pathname = usePathname();
  const router = useRouter();

  const handleLogout = async () => {
    await logout();
    // router.replace ensures the login page replaces the current history entry
    // so the Back button can't navigate back to the dashboard.
    // router.refresh() flushes Next.js's client-side route cache so middleware
    // re-evaluates on the next navigation (belt-and-suspenders alongside the
    // httpOnly cookie that was just cleared server-side).
    router.replace("/login");
    router.refresh();
  };

  return (
    <header className="relative z-[9999] border-b border-white/10 bg-[#07100e]/95 backdrop-blur-md">
      {/* a hairline teal glow along the top edge — the same accent as the
          login console, so the whole app reads as one system */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-teal-400/60 to-transparent" />
      <RerouteToasts />
      <div className="flex items-center justify-between px-6 py-3 lg:px-8">
        <div className="flex items-center gap-8">
          {/* Was Link href="/" — that sent people out of the console and onto
              the public marketing site. The dashboard logo should keep you
              inside the app, at the home for your role. */}
          <Link href={homePathForRole(user?.role)} className="flex items-center gap-2">
            <svg width="22" height="22" viewBox="0 0 32 32" fill="none" aria-hidden>
              <path d="M2 20c3-4 6-6 9-6s5.5 3 8.5 3 5-2.5 8.5-3" stroke="#2DD4BF" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M4 14c3-5 6.5-8 10-8s6 3.5 9 3.5 4.5-1.8 6-3.5" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
            <span className="text-[15px] font-bold tracking-tight text-white">PRAVAH</span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex">
            {SECTIONS.map((s) => {
              const active = pathname === s.href;
              return (
                <Link
                  key={s.href}
                  href={s.href}
                  className={`relative rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                    active ? "text-teal-300" : "text-white/45 hover:text-white"
                  }`}
                >
                  {active && (
                    <span className="absolute inset-0 -z-10 rounded-full border border-teal-400/25 bg-teal-400/10" />
                  )}
                  {s.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <LiveClock />
          <span className="hidden h-4 w-px bg-white/10 lg:block" />
          <SchedulerControl />
          <NotificationBell />
          <ConnectionSignal status={status} />
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-500 text-[12px] font-semibold text-neutral-950">
              {(user?.name ?? "?").slice(0, 2).toUpperCase()}
            </span>
            <div className="hidden leading-tight sm:block">
              <div className="text-[12.5px] font-medium text-white">{user?.name ?? "—"}</div>
              <div className="text-[11px] text-white/35">{user ? ROLE_LABEL[user.role] : ""}</div>
            </div>
            <button
              onClick={handleLogout}
              className="ml-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-white/35 hover:bg-white/10 hover:text-white"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}