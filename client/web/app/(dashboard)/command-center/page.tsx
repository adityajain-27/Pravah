"use client";

import { useEffect } from "react";
import { useDashboardStore } from "@/store/dashboardStore";
import { CommandNav } from "@/components/command/CommandNav";
import { TopMetrics } from "@/components/command/TopMetrics";
import { EventStream } from "@/components/command/EventStream";
import { IntelligencePanel } from "@/components/command/IntelligencePanel";
import { ConvoyStrip } from "@/components/command/ConvoyStrip";
import { CommandMap } from "@/components/command/CommandMap";
import { IntelligenceDrawer } from "@/components/command/IntelligenceDrawer";

export default function CommandCenterPage() {
  const connect = useDashboardStore((s) => s.connect);

  // Opens the single app-wide realtime connection for as long as this
  // screen is mounted. In production this is the Socket.io client from
  // the spec's "Realtime Architecture" section; see store/commandCenterStore.ts.
  useEffect(() => {
    const disconnect = connect();
    return disconnect;
  }, [connect]);

  return (
    <div className="bg-command flex h-dvh flex-col overflow-hidden">
      <CommandNav />

      {/* relative: the containing block for IntelligenceDrawer's absolute
          overlay, so the drawer covers the dashboard but never the nav. */}
      <div className="relative flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 lg:px-6 lg:pb-6">
        <TopMetrics />

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[280px_1fr_300px]">
          <div className="hidden min-h-0 lg:block">
            <EventStream />
          </div>
          <div className="min-h-[360px]">
            <CommandMap />
          </div>
          <div className="hidden min-h-0 lg:block">
            <IntelligencePanel />
          </div>
        </div>

        <ConvoyStrip />

        <IntelligenceDrawer />
      </div>
    </div>
  );
}
