"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useDashboardStore, type ConnectionStatus } from "@/store/dashboardStore";
import { useAuthStore } from "@/store/authStore";
import { NotificationBell } from "@/components/command/NotificationBell";
import { SchedulerControl } from "@/components/command/SchedulerControl";
import { AppearanceMenu } from "@/components/command/AppearanceMenu";
import { ROLE_LABEL, homePathForRole, navForRole } from "@/lib/roles";
import { CommandPalette } from "@/components/command/CommandPalette";
import { OfflineBanner } from "@/components/ui/offline-banner";
import { Kbd } from "@/components/ui/kbd";
import { toast } from "@/components/ui/toast";

// Compact labels for the top bar. The full names stay in the command palette
// and page titles; in the bar, two-line wrapped labels pushed Sign out off
// the edge of the screen.
const SHORT_LABEL: Record<string, string> = {
  "/command-center": "Command",
  "/situational-awareness": "Situation",
  "/reports": "Verification",
  "/disruptions": "Disruptions",
  "/dispatch": "Dispatch",
  "/routes": "Routes",
  "/fleet": "Fleet",
  "/staff": "Staff",
  "/shipments": "Shipments",
};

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
  return <span className="hidden whitespace-nowrap font-mono text-[11px] tracking-wide text-white/50 2xl:inline">{time} IST</span>;
}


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
// this is how an officer finds out it actually happened. The store queues the
// batch results; this hands each one to the shared toast and clears it.
// Summarizes rather than listing every truck, since the per-trip detail
// already lives on that trip's route panel.
function RerouteToasts() {
  const toasts = useDashboardStore((s) => s.rerouteToasts);
  const dismiss = useDashboardStore((s) => s.dismissRerouteToast);

  useEffect(() => {
    for (const { id, result } of toasts) {
      const failed = result.rerouted_trucks.filter((t) => t.status === "failed").length;
      const plural = result.total_trucks_evaluated === 1 ? "" : "s";
      toast({
        title: `Disruption #${result.disruption_id}: ${result.rerouted_trucks_count} of ${result.total_trucks_evaluated} truck${plural} rerouted`,
        description: failed > 0 ? `${failed} failed` : undefined,
        tone: failed > 0 ? "warn" : "success",
        duration: 8000,
      });
      dismiss(id);
    }
  }, [toasts, dismiss]);

  return null;
}

export function CommandNav() {
  const status = useDashboardStore((s) => s.connectionStatus);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const pathname = usePathname();
  const router = useRouter();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const sections = navForRole(user?.role);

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
    <header className="sticky top-0 z-[9999] border-b border-white/10 bg-[#07100e]/95 shadow-[0_10px_30px_-18px_rgba(0,0,0,0.6)] backdrop-blur-xl">
      {/* a hairline teal glow along the top edge, the same accent as the
          login console, so the whole app reads as one system */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-teal-400/70 to-transparent" />
      <RerouteToasts />
      <div className="flex items-center justify-between gap-4 px-4 py-2.5 lg:px-8">
        <div className="flex min-w-0 items-center gap-6 xl:gap-8">
          {/* Keeps people inside the app, at the home for their role. */}
          <Link href={homePathForRole(user?.role)} className="flex shrink-0 items-center gap-2">
            <img src="/images/pravah-logo.png" alt="" width={30} height={30} className="h-[30px] w-auto drop-shadow-[0_2px_8px_rgba(20,184,153,0.35)]" />
            <span className="font-display text-[16px] font-bold tracking-tight text-white">PRAVAH</span>
          </Link>
          <nav aria-label="Primary" className="nav-scroll hidden min-w-0 items-center gap-0.5 overflow-x-auto md:flex">
            {sections.map((s) => {
              const active = pathname === s.href || pathname.startsWith(`${s.href}/`);
              return (
                <Link
                  key={s.href}
                  href={s.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors ${
                    active ? "text-teal-200" : "text-white/50 hover:text-white"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 -z-10 rounded-full border border-teal-400/30 bg-gradient-to-b from-teal-400/20 to-teal-400/5 shadow-[0_0_18px_-4px_rgba(45,212,191,0.55)]"
                    />
                  )}
                  {SHORT_LABEL[s.href] ?? s.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <LiveClock />
          <span className="hidden h-4 w-px bg-white/10 2xl:block" />
          <button
            onClick={() => setPaletteOpen(true)}
            aria-label="Open command palette"
            className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-white/45 transition-colors hover:border-teal-400/40 hover:text-white/80 xl:flex"
          >
            Search <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
          </button>
          <SchedulerControl />
          <AppearanceMenu />
          <NotificationBell />
          <ConnectionSignal status={status} />
          <div className="flex items-center gap-2.5">
            <span
              title={user ? `${user.name}, ${ROLE_LABEL[user.role]}` : undefined}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-300 to-teal-500 text-[12px] font-bold text-neutral-950 ring-2 ring-teal-300/20"
            >
              {(user?.name ?? "?").slice(0, 2).toUpperCase()}
            </span>
            <div className="hidden max-w-[130px] leading-tight 2xl:block">
              <div className="truncate text-[12.5px] font-medium text-white">{user?.name ?? "-"}</div>
              <div className="truncate text-[11px] text-white/40">{user ? ROLE_LABEL[user.role] : ""}</div>
            </div>
            <button
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
              className="flex h-8 w-8 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/10 hover:text-white"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <path d="m16 17 5-5-5-5" />
                <path d="M21 12H9" />
              </svg>
            </button>
          </div>

          <button
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="relative flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white md:hidden"
          >
            <span aria-hidden className={`absolute h-0.5 w-4 rounded-full bg-current transition-transform duration-300 ${menuOpen ? "rotate-45" : "-translate-y-[3px]"}`} />
            <span aria-hidden className={`absolute h-0.5 w-4 rounded-full bg-current transition-transform duration-300 ${menuOpen ? "-rotate-45" : "translate-y-[3px]"}`} />
          </button>
        </div>
      </div>

      {/* phone / small tablet: the link row was hidden below md with no replacement */}
      {menuOpen && (
        <nav aria-label="Primary mobile" className="border-t border-white/10 px-4 pb-4 pt-2 md:hidden">
          <ul className="grid grid-cols-2 gap-2">
            {sections.map((s) => {
              const active = pathname === s.href || pathname.startsWith(`${s.href}/`);
              return (
                <li key={s.href}>
                  <Link
                    href={s.href}
                    onClick={() => setMenuOpen(false)}
                    className={`block rounded-xl border px-3.5 py-3 text-[14px] font-medium ${
                      active ? "border-teal-400/40 bg-teal-400/10 text-teal-200" : "border-white/10 text-white/70"
                    }`}
                  >
                    {s.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      <OfflineBanner />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </header>
  );
}