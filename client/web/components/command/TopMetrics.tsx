"use client";

import { useEffect, useMemo } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { useDashboardStore } from "@/store/dashboardStore";
import { num } from "@/lib/format";
import {
  IconRoute, IconTriangleAlert, IconTruck, IconGauge, IconPackage,
} from "@/components/marketing/icons";

type Tone = "neutral" | "warn" | "danger";

const TONE_RING: Record<Tone, string> = {
  neutral: "bg-teal-50 text-teal-600 ring-1 ring-inset ring-teal-600/15",
  warn: "bg-amber-50 text-amber-600 ring-1 ring-inset ring-amber-600/15",
  danger: "bg-red-50 text-red-600 ring-1 ring-inset ring-red-600/15",
};

const TONE_BAR: Record<Tone, string> = {
  neutral: "bg-teal-500",
  warn: "bg-amber-500",
  danger: "bg-red-500",
};

// Counts up/down smoothly between values instead of popping — the numbers
// update live off the websocket feed, and a hard swap every few seconds
// reads as flicker rather than "this is live data."
function AnimatedNumber({ value }: { value: number }) {
  const motionValue = useMotionValue(value);
  const spring = useSpring(motionValue, { stiffness: 140, damping: 22, mass: 0.6 });
  const rounded = useTransform(spring, (v) => Math.round(v).toLocaleString("en-IN"));

  useEffect(() => {
    motionValue.set(value);
  }, [value, motionValue]);

  return <motion.span>{rounded}</motion.span>;
}

function Metric({
  icon,
  label,
  value,
  sub,
  tone = "neutral",
  bar,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  sub?: string;
  tone?: Tone;
  /** 0–1 share of `value` that is the severe part — a proportion bar, not a trend. */
  bar?: number;
}) {
  return (
    <div className="group flex min-w-[150px] flex-1 items-center gap-3 px-4 py-3 transition-colors first:pl-5 last:pr-5 hover:bg-black/[0.015]">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform group-hover:scale-105 ${TONE_RING[tone]}`}>
        {icon}
      </span>
      <div className="min-w-0 leading-tight">
        <div className="text-[10.5px] font-medium uppercase tracking-wide text-neutral-400">{label}</div>
        <div className="text-[17px] font-semibold tabular-nums text-neutral-900">
          <AnimatedNumber value={value} />
        </div>
        {sub && <div className="truncate text-[10.5px] text-neutral-400">{sub}</div>}
        {/* Severity share of the total. Deliberately a proportion, not a
            sparkline — none of these endpoints returns a historical series,
            so a trend line would be drawn from nothing. */}
        {bar != null && (
          <div className="mt-1 h-0.5 w-full overflow-hidden rounded-full bg-neutral-100">
            <motion.div
              className={`h-full rounded-full ${TONE_BAR[tone]}`}
              animate={{ width: `${Math.round(Math.min(1, Math.max(0, bar)) * 100)}%` }}
              transition={{ duration: 0.5, ease: "easeOut" }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

// Every number here comes straight off /disruptions, /alerts, /field-reports,
// /vehicles and /situational-awareness. Network-resilience and isolated-node
// scores were fake FastAPI digital-twin fields — there is no real equivalent
// yet (Phase 2), so they're gone rather than shown against nothing.
export function TopMetrics() {
  const disruptions = useDashboardStore((s) => s.disruptions);
  const alerts = useDashboardStore((s) => s.alerts);
  const vehicles = useDashboardStore((s) => s.vehicles);
  const supplyGaps = useDashboardStore((s) => s.supplyGaps);
  // A real server-side count, not a filter over the loaded page — the
  // verification queue now fetches only the active filter, so deriving this
  // from `fieldReports` would read 0 whenever the officer is viewing
  // "confirmed". See dashboardStore#refreshFieldReports.
  const pendingReports = useDashboardStore((s) => s.pendingReportCount);

  const stats = useMemo(() => {
    const active = disruptions.filter((d) => d.status === "active").length;
    const critical = disruptions.filter((d) => d.severity === "critical").length;
    const severeAlerts = alerts.filter((a) => a.severity === "critical" || a.severity === "emergency").length;
    const cutOff = supplyGaps.filter((g) => g.is_cut_off).length;
    // Three days is roughly the turnaround for a relief convoy into interior
    // NER, so it's the "dispatch now" threshold.
    const lowStock = supplyGaps.filter((g) => {
      const d = num(g.stock_days_remaining);
      return d != null && d <= 3;
    }).length;
    const onTrip = vehicles.filter((v) => v.status === "on_trip").length;
    return { active, critical, severeAlerts, cutOff, lowStock, onTrip };
  }, [disruptions, alerts, supplyGaps, vehicles]);

  return (
    <div className="glass-panel-light flex items-stretch divide-x divide-neutral-100 overflow-x-auto rounded-2xl">
      <Metric
        icon={<IconTriangleAlert className="h-4 w-4" />}
        label="Active disruptions"
        value={stats.active}
        sub={stats.critical ? `${stats.critical} critical` : "none critical"}
        tone={stats.critical ? "danger" : "neutral"}
        bar={stats.active ? stats.critical / stats.active : 0}
      />
      <Metric
        icon={<IconGauge className="h-4 w-4" />}
        label="Live alerts"
        value={alerts.length}
        sub={stats.severeAlerts ? `${stats.severeAlerts} critical+` : "all routine"}
        tone={stats.severeAlerts ? "warn" : "neutral"}
        bar={alerts.length ? stats.severeAlerts / alerts.length : 0}
      />
      <Metric
        icon={<IconRoute className="h-4 w-4" />}
        label="Awaiting review"
        value={pendingReports}
        sub="field reports"
        tone={pendingReports ? "warn" : "neutral"}
      />
      <Metric
        icon={<IconPackage className="h-4 w-4" />}
        label="Zones cut off"
        value={stats.cutOff}
        sub={stats.lowStock ? `${stats.lowStock} under 3 days stock` : `${supplyGaps.length} gaps tracked`}
        tone={stats.cutOff ? "danger" : stats.lowStock ? "warn" : "neutral"}
      />
      <Metric
        icon={<IconTruck className="h-4 w-4" />}
        label="Fleet"
        value={vehicles.length}
        sub={`${stats.onTrip} on trip`}
        bar={vehicles.length ? stats.onTrip / vehicles.length : 0}
      />
    </div>
  );
}