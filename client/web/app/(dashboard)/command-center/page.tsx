"use client";

import { useEffect } from "react";
import { motion } from "framer-motion";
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

// A quick staggered reveal for the flagship screen's three zones (metrics,
// map row, bottom strip) on first paint only — PageTransition in the layout
// already fades the whole route in on navigation, this just sequences what's
// *inside* this one page so it doesn't all pop in at once.
const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
};
const riseIn = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: "easeOut" as const } },
};

export default function CommandCenterPage() {
  const connect = useDashboardStore((s) => s.connect);
  const supplyGaps = useDashboardStore((s) => s.supplyGaps);
  const bottlenecks = useDashboardStore((s) => s.bottlenecks);
  const disruptions = useDashboardStore((s) => s.disruptions);
  const pendingReports = useDashboardStore((s) => s.pendingReportCount);
  const activeCount = disruptions.filter((d) => d.status === "active").length;

  // Opens the single app-wide realtime connection for as long as this
  // screen is mounted. In production this is the Socket.io client from
  // the spec's "Realtime Architecture" section; see store/commandCenterStore.ts.
  useEffect(() => {
    const disconnect = connect();
    return disconnect;
  }, [connect]);

  return (
    <div className="bg-command ix-root flex h-dvh flex-col overflow-hidden">
      <CommandNav />

      {/* relative: the containing block for IntelligenceDrawer's absolute
          overlay, so the drawer covers the dashboard but never the nav.
          overflow-y-auto because the bottom strip pushes the page past the
          viewport — the old layout was viewport-locked with nothing below
          the map to scroll to. */}
      <motion.div
        variants={stagger}
        initial="hidden"
        animate="show"
        className="scrollbar-thin relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4 lg:px-6 lg:pb-6"
      >
        <motion.div variants={riseIn} className="flex flex-wrap items-end justify-between gap-3 pt-5">
          <div>
            <span className="ix-eyebrow"><i />Live operations</span>
            <h1 className="ix-title">Command center</h1>
            <p className="ix-sub">
              {activeCount === 0
                ? "All corridors are clear right now."
                : `${activeCount} active ${activeCount === 1 ? "disruption" : "disruptions"} across the North East`}
              {pendingReports > 0 ? `, ${pendingReports} ${pendingReports === 1 ? "report" : "reports"} waiting for review.` : "."}
            </p>
          </div>
        </motion.div>

        <motion.div variants={riseIn}>
          <TopMetrics />
        </motion.div>

        {/* The map gets the most pixels — it's the thing an officer reads
            first. EventStream left, confidence/alerts right. */}
        <motion.div
          variants={riseIn}
          className="grid min-h-0 grid-cols-1 gap-3 lg:h-[calc(100dvh-19rem)] lg:min-h-[420px] lg:grid-cols-[280px_1fr_300px]"
        >
          <div className="hidden min-h-0 lg:block">
            <EventStream />
          </div>
          <div className="min-h-[380px]">
            <CommandMap />
          </div>
          <div className="hidden min-h-0 lg:block">
            <IntelligencePanel />
          </div>
        </motion.div>

        {/* Bottom strip: the two situational-awareness reads plus the fleet
            roster. Compact mode caps each at 6 rows — the full lists live on
            /situational-awareness. */}
        <motion.div variants={riseIn} className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="max-h-[300px] min-h-[220px]">
            <SupplyGapPanel gaps={supplyGaps} compact />
          </div>
          <div className="max-h-[300px] min-h-[220px]">
            <BottleneckPanel bottlenecks={bottlenecks} compact />
          </div>
        </motion.div>

        <motion.div variants={riseIn}>
          <ConvoyStrip />
        </motion.div>

        <IntelligenceDrawer />
      </motion.div>
    </div>
  );
}