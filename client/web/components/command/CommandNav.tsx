"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDashboardStore } from "@/store/dashboardStore";
import { useAuthStore } from "@/store/authStore";
import { ROLE_LABEL } from "@/lib/roles";

const SECTIONS = [
  { href: "/command-center", label: "Command Center" },
  { href: "/reports", label: "Verification queue" },
  { href: "/dispatch", label: "Dispatch" },
  { href: "/routes", label: "Route planner" },
];

export function CommandNav() {
  const status = useDashboardStore((s) => s.connectionStatus);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const pathname = usePathname();

  const statusLabel =
    status === "live" ? "Live" : status === "connecting" ? "Connecting" : "Offline";
  const statusDot =
    status === "live" ? "bg-teal-500" : status === "connecting" ? "bg-amber-500" : "bg-red-500";

  return (
    <header className="border-b border-neutral-200/70 bg-white/85 backdrop-blur-md">
      <div className="flex items-center justify-between px-6 py-3.5 lg:px-8">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2">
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

        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5 rounded-full bg-neutral-100 px-3 py-1.5 text-[11px] font-medium text-neutral-600 ring-1 ring-neutral-200">
            <span className={`h-1.5 w-1.5 rounded-full ${statusDot} ${status === "live" ? "pulse-dot" : ""}`} />
            {statusLabel}
          </span>
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-600 text-[12px] font-semibold text-white">
              {(user?.name ?? "?").slice(0, 2).toUpperCase()}
            </span>
            <div className="hidden leading-tight sm:block">
              <div className="text-[12.5px] font-medium text-neutral-900">{user?.name ?? "—"}</div>
              <div className="text-[11px] text-neutral-400">{user ? ROLE_LABEL[user.role] : ""}</div>
            </div>
            <button
              onClick={() => logout()}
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
