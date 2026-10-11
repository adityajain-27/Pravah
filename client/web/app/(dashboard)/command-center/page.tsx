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

  // Opens the single app-wide realtime connection for as long as this
  // screen is mounted. In production this is the Socket.io client from
  // the spec's "Realtime Architecture" section; see store/commandCenterStore.ts.
  useEffect(() => {
    const disconnect = connect();
    return disconnect;
  }, [connect]);

  return (
    <div className="bg-command flex min-h-dvh flex-col">
      <CommandNav />

      {/* Main dashboard content container */}
      <motion.div
        variants={stagger}
        initial="hidden"
        animate="show"
        className="relative mx-auto flex w-full max-w-[1720px] flex-1 flex-col gap-2.5 px-3 py-2.5 lg:gap-3 lg:px-5 lg:py-3"
      >
        {/* KPI metric cards: 5 evenly spaced in one compact row */}
        <motion.div variants={riseIn}>
          <TopMetrics />
        </motion.div>

        {/* Balanced 3-column layout:
            Left: Live Event Stream (~20%)
            Center: Dominant interactive map (~60%)
            Right: Recent Alerts & Intelligence (~20%) */}
        <motion.div
          variants={riseIn}
          className="grid grid-cols-1 gap-2.5 lg:gap-3 lg:h-[calc(100dvh-13.5rem)] lg:min-h-[440px] lg:max-h-[530px] lg:grid-cols-[1fr_3fr_1fr]"
        >
          <div className="order-2 h-[420px] lg:order-1 lg:h-full">
            <EventStream />
          </div>
          <div className="order-1 h-[460px] lg:order-2 lg:h-full">
            <CommandMap />
          </div>
          <div className="order-3 h-[420px] lg:order-3 lg:h-full">
            <IntelligencePanel />
          </div>
        </motion.div>

        {/* Bottom situational awareness sections */}
        <motion.div variants={riseIn} className="grid grid-cols-1 gap-2.5 lg:gap-3 lg:grid-cols-2">
          <div className="min-h-[220px]">
            <SupplyGapPanel gaps={supplyGaps} compact />
          </div>
          <div className="min-h-[220px]">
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