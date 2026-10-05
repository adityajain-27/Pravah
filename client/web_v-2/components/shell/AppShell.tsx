"use client";

import type { ReactNode } from "react";
import { OfflineBanner } from "@/components/ui/offline-banner";
import { BottomNav, NavRail } from "./NavRail";
import { TopBar } from "./TopBar";
import { useFormat, useT } from "@/lib/i18n";
import { useRealtimeStore } from "@/store/realtimeStore";

/**
 * Authenticated frame. The content slot is deliberately full-bleed (no padding) so map pages can fill it;
 * other pages add their own spacing, e.g. via <PageHeader>/<Panel>.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const t = useT("shell");
  const fmt = useFormat();
  const lastSynced = useRealtimeStore((s) => s.lastSyncedAt);
  return (
    <div className="flex h-dvh overflow-hidden bg-paper font-ui text-ink">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-[70] focus:rounded-control focus:border focus:border-ink focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-ink focus:outline-none focus:ring-2 focus:ring-focus"
      >
        {t("app.skipToContent")}
      </a>
      <NavRail />
      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineBanner
          message={t("status.browserOffline")}
          lastSynced={lastSynced ? fmt.time(lastSynced) : undefined}
        />
        <TopBar />
        <main id="main" tabIndex={-1} className="relative min-h-0 flex-1 overflow-y-auto outline-none">
          {children}
        </main>
        <BottomNav />
      </div>
    </div>
  );
}
