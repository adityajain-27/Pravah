"use client";

// Realtime Situational Awareness & Operational Risk Console.
//
// Surfaces:
// 1. Live supply gaps & critical shortage zones (/situational-awareness/supply-gaps)
// 2. Bottleneck road corridors by disrupted segment count (/situational-awareness/bottlenecks)
// 3. District connectivity & accessibility indices (/situational-awareness/accessibility)
// 4. Bridge load-rating limits & engineering overrides (/bridges)
// 5. ML-assisted batch risk re-scoring trigger (/predictions/refresh)
//
// Connected to live Socket.IO and the Express + PostgreSQL backend.

import { useEffect, useState } from "react";
import { useDashboardStore } from "@/store/dashboardStore";
import { CommandNav } from "@/components/command/CommandNav";
import { SupplyGapPanel } from "@/components/command/SupplyGapPanel";
import { BottleneckPanel } from "@/components/command/BottleneckPanel";
import { BridgePanel } from "@/components/command/BridgePanel";
import { DistrictConnectivityPanel } from "@/components/command/DistrictConnectivityPanel";
import { PredictionRefresh } from "@/components/command/PredictionRefresh";
import { num, timeAgo } from "@/lib/format";
import { IconTriangleAlert, IconPackage, IconRoute, IconLoader2 } from "@/components/marketing/icons";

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
    <div className="glass-panel-light flex items-center gap-3 rounded-2xl px-4 py-3.5 shadow-sm transition-all hover:shadow">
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
  const connect = useDashboardStore((s) => s.connect);
  const supplyGaps = useDashboardStore((s) => s.supplyGaps);
  const bottlenecks = useDashboardStore((s) => s.bottlenecks);
  const situationalLoading = useDashboardStore((s) => s.situationalLoading);
  const situationalLastUpdated = useDashboardStore((s) => s.situationalLastUpdated);
  const refreshSituational = useDashboardStore((s) => s.refreshSituational);
  const connectionStatus = useDashboardStore((s) => s.connectionStatus);

  const [refreshing, setRefreshing] = useState(false);

  // Opens the live Socket.IO connection and runs automated polling sync
  // so alerts and live reroutes continuously refresh situational state.
  useEffect(() => {
    const disconnect = connect();
    return disconnect;
  }, [connect]);

  useEffect(() => {
    refreshSituational().catch(() => {});
  }, [refreshSituational]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshSituational();
    } finally {
      setRefreshing(false);
    }
  };

  const cutOff = supplyGaps.filter((g) => g.is_cut_off);
  const critical = supplyGaps.filter((g) => g.severity === "critical");
  const soonest = supplyGaps.reduce<{ zone: string; days: number } | null>((acc, g) => {
    const d = num(g.stock_days_remaining);
    if (d == null) return acc;
    if (!acc || d < acc.days) return { zone: g.zone?.name ?? `Zone ${g.zone_id ?? "?"}`, days: d };
    return acc;
  }, null);
  const disruptedSegments = bottlenecks.reduce((n, b) => n + b.disrupted_segment_count, 0);

  const isBusy = situationalLoading || refreshing;

  return (
    <div className="bg-command flex min-h-dvh flex-col">
      <CommandNav />

      <div className="flex flex-1 flex-col gap-3 px-4 pb-6 pt-4 lg:px-6">
        {/* Page Header with Realtime Status and Refresh Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-[19px] font-bold tracking-tight text-neutral-900">Situational awareness</h1>
              <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live DB Sync
              </span>
            </div>
            <p className="mt-0.5 text-[12.5px] text-neutral-500">
              Where supply is running out, and which corridors are causing it.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-neutral-400">
              {situationalLastUpdated ? `Updated ${timeAgo(situationalLastUpdated)}` : "Syncing..."}
            </span>
            <button
              onClick={handleManualRefresh}
              disabled={isBusy}
              className="flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-[11.5px] font-medium text-neutral-700 shadow-sm hover:bg-neutral-50 disabled:opacity-50"
            >
              {isBusy ? (
                <>
                  <IconLoader2 className="h-3.5 w-3.5 animate-spin text-teal-600" />
                  <span>Syncing...</span>
                </>
              ) : (
                <>
                  <span className="text-teal-600 font-bold">↻</span>
                  <span>Refresh</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Top KPI Summary Metrics */}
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

        {/* Core Tactical Panels: Supply Gaps & Corridor Bottlenecks */}
        <div className="grid min-h-0 grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="min-h-[320px] lg:max-h-[480px]">
            <SupplyGapPanel gaps={supplyGaps} />
          </div>
          <div className="min-h-[320px] lg:max-h-[480px]">
            <BottleneckPanel bottlenecks={bottlenecks} />
          </div>
        </div>

        {/* Live District Connectivity & Accessibility from Database */}
        <div className="min-h-[360px] lg:max-h-[540px]">
          <DistrictConnectivityPanel />
        </div>

        {/* Bridges & Load Limit Registry with Inline Override */}
        <div className="min-h-[320px] lg:max-h-[520px]">
          <BridgePanel />
        </div>

        {/* ML Risk Re-scoring (Admin role restricted) */}
        <PredictionRefresh />
      </div>
    </div>
  );
}
