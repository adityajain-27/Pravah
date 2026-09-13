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
import { SupplyGapPanel } from "@/components/command/SupplyGapPanel";
import { BottleneckPanel } from "@/components/command/BottleneckPanel";

export default function CommandCenterPage() {
  const connect = useDashboardStore((s) => s.connect);
  const supplyGaps = useDashboardStore((s) => s.supplyGaps);
  const bottlenecks = useDashboardStore((s) => s.bottlenecks);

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
          overlay, so the drawer covers the dashboard but never the nav.
          overflow-y-auto because the bottom strip pushes the page past the
          viewport — the old layout was viewport-locked with nothing below
          the map to scroll to. */}
      <div className="scrollbar-thin relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4 lg:px-6 lg:pb-6">
        <TopMetrics />

        {/* The map gets the most pixels — it's the thing an officer reads
            first. EventStream left, confidence/alerts right. */}
        <div className="grid min-h-0 grid-cols-1 gap-3 lg:h-[calc(100dvh-19rem)] lg:min-h-[420px] lg:grid-cols-[280px_1fr_300px]">
          <div className="hidden min-h-0 lg:block">
            <EventStream />
          </div>
          <div className="min-h-[380px]">
            <CommandMap />
          </div>
          <div className="hidden min-h-0 lg:block">
            <IntelligencePanel />
          </div>
        </div>

        {/* Bottom strip: the two situational-awareness reads plus the fleet
            roster. Compact mode caps each at 6 rows — the full lists live on
            /situational-awareness. */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="max-h-[300px] min-h-[220px]">
            <SupplyGapPanel gaps={supplyGaps} compact />
          </div>
          <div className="max-h-[300px] min-h-[220px]">
            <BottleneckPanel bottlenecks={bottlenecks} compact />
          </div>
        </div>

        <ConvoyStrip />

        <IntelligenceDrawer />
      </div>
    </div>
  );
}
