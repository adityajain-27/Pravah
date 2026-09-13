"use client";

// The /situational-awareness module had no UI at all. This page surfaces the
// two endpoints that ARE implemented — supply-gaps and bottlenecks — plus the
// bridge/load-limit table from /bridges.
//
// /situational-awareness/connectivity and /accessibility deliberately return
// 501 NOT_IMPLEMENTED (they need nightly worker jobs), so they're shown as an
// explicit "not built yet" note rather than being wired to a route that would
// only ever error.

import { useEffect } from "react";
import { useDashboardStore } from "@/store/dashboardStore";
import { CommandNav } from "@/components/command/CommandNav";
import { SupplyGapPanel } from "@/components/command/SupplyGapPanel";
import { BottleneckPanel } from "@/components/command/BottleneckPanel";
import { BridgePanel } from "@/components/command/BridgePanel";
import { PredictionRefresh } from "@/components/command/PredictionRefresh";
import { num } from "@/lib/format";
import { IconTriangleAlert, IconPackage, IconRoute, IconWifiOff } from "@/components/marketing/icons";

function Stat({
  icon,
  label,
  value,
  sub,
  tone = "neutral",
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  tone?: "neutral" | "danger" | "warn";
}) {
  const ring =
    tone === "danger"
      ? "bg-red-50 text-red-600"
      : tone === "warn"
        ? "bg-amber-50 text-amber-600"
        : "bg-teal-50 text-teal-600";
  return (
    <div className="glass-panel-light flex items-center gap-3 rounded-2xl px-4 py-3.5">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${ring}`}>{icon}</span>
      <div className="min-w-0 leading-tight">
        <div className="text-[10.5px] font-medium uppercase tracking-wide text-neutral-400">{label}</div>
        <div className="text-[19px] font-semibold text-neutral-900">{value}</div>
        {sub && <div className="truncate text-[11px] text-neutral-400">{sub}</div>}
      </div>
    </div>
  );
}

export default function SituationalAwarenessPage() {
  const supplyGaps = useDashboardStore((s) => s.supplyGaps);
  const bottlenecks = useDashboardStore((s) => s.bottlenecks);
  const refreshSituational = useDashboardStore((s) => s.refreshSituational);

  // This page doesn't open the socket (the command centre owns that) — a
  // single fetch on mount is enough; supply gaps change on a human timescale.
  useEffect(() => {
    refreshSituational().catch(() => {});
  }, [refreshSituational]);

  const cutOff = supplyGaps.filter((g) => g.is_cut_off);
  const critical = supplyGaps.filter((g) => g.severity === "critical");
  const soonest = supplyGaps.reduce<{ zone: string; days: number } | null>((acc, g) => {
    const d = num(g.stock_days_remaining);
    if (d == null) return acc;
    if (!acc || d < acc.days) return { zone: g.zone?.name ?? `Zone ${g.zone_id ?? "?"}`, days: d };
    return acc;
  }, null);
  const disruptedSegments = bottlenecks.reduce((n, b) => n + b.disrupted_segment_count, 0);

  return (
    <div className="bg-command flex min-h-dvh flex-col">
      <CommandNav />

      <div className="flex flex-1 flex-col gap-3 px-4 pb-6 pt-4 lg:px-6">
        <div>
          <h1 className="text-[19px] font-bold tracking-tight text-neutral-900">Situational awareness</h1>
          <p className="mt-0.5 text-[12.5px] text-neutral-500">
            Where supply is running out, and which corridors are causing it.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            icon={<IconTriangleAlert className="h-4 w-4" />}
            label="Zones cut off"
            value={String(cutOff.length)}
            sub={cutOff.length ? "no viable route in" : "all zones reachable"}
            tone={cutOff.length ? "danger" : "neutral"}
          />
          <Stat
            icon={<IconPackage className="h-4 w-4" />}
            label="Critical gaps"
            value={String(critical.length)}
            sub={`${supplyGaps.length} tracked in total`}
            tone={critical.length ? "warn" : "neutral"}
          />
          <Stat
            icon={<IconPackage className="h-4 w-4" />}
            label="Lowest stock"
            value={soonest ? (soonest.days < 1 ? "<1 day" : `${soonest.days.toFixed(1)} d`) : "—"}
            sub={soonest?.zone}
            tone={soonest && soonest.days <= 3 ? "danger" : "neutral"}
          />
          <Stat
            icon={<IconRoute className="h-4 w-4" />}
            label="Disrupted segments"
            value={String(disruptedSegments)}
            sub={`across ${bottlenecks.length} corridor${bottlenecks.length === 1 ? "" : "s"}`}
            tone={disruptedSegments ? "warn" : "neutral"}
          />
        </div>

        <div className="grid min-h-0 grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="min-h-[320px] lg:max-h-[480px]">
            <SupplyGapPanel gaps={supplyGaps} />
          </div>
          <div className="min-h-[320px] lg:max-h-[480px]">
            <BottleneckPanel bottlenecks={bottlenecks} />
          </div>
        </div>

        <div className="min-h-[320px] lg:max-h-[520px]">
          <BridgePanel />
        </div>

        {/* Renders nothing for non-admins — requireRole("admin") on the route. */}
        <PredictionRefresh />

        {/* Honest about the two stubbed endpoints rather than hiding them —
            they're real planned capability, just not built. */}
        <div className="glass-panel-light flex items-start gap-3 rounded-2xl px-4 py-3.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-400">
            <IconWifiOff className="h-4 w-4" />
          </span>
          <div className="text-[11.5px] leading-relaxed text-neutral-500">
            <span className="font-semibold text-neutral-700">Connectivity &amp; accessibility scoring is not live yet.</span>{" "}
            Both endpoints return <code className="rounded bg-neutral-100 px-1 text-[10.5px]">501</code> until the
            nightly graph-analysis job exists — it needs a full pgRouting pass over every zone pair, which is too slow
            to run per-request. Cut-off status above comes from the supply-gap table&apos;s own{" "}
            <code className="rounded bg-neutral-100 px-1 text-[10.5px]">is_cut_off</code> flag, not from that job.
          </div>
        </div>
      </div>
    </div>
  );
}
