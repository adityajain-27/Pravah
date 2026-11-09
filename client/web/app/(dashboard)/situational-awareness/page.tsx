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
import { SupplyGapPanel } from "@/components/command/SupplyGapPanel";
import { BottleneckPanel } from "@/components/command/BottleneckPanel";
import { BridgePanel } from "@/components/command/BridgePanel";
import { DistrictConnectivityPanel } from "@/components/command/DistrictConnectivityPanel";
import { PredictionRefresh } from "@/components/command/PredictionRefresh";
import { num, timeAgo } from "@/lib/format";
import { PageShell, Stat, StatStrip } from "@/components/ui/ix";

export default function SituationalAwarenessPage() {
  const supplyGaps = useDashboardStore((s) => s.supplyGaps);
  const bottlenecks = useDashboardStore((s) => s.bottlenecks);
  const situationalLastUpdated = useDashboardStore((s) => s.situationalLastUpdated);
  const refreshSituational = useDashboardStore((s) => s.refreshSituational);

  const [refreshing, setRefreshing] = useState(false);

  // Single fetch on mount — updates naturally with DB state without constant polling lag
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

  return (
    <PageShell
      eyebrow={situationalLastUpdated ? `Live · updated ${timeAgo(situationalLastUpdated)}` : "Live"}
      title="Situational awareness"
      subtitle="Where supply is running out, and which corridors are causing it."
      width="wide"
      actions={
        <button onClick={handleManualRefresh} disabled={refreshing} className="ix-btn ix-btn-quiet ix-btn-sm">
          {refreshing ? "Syncing…" : "Refresh"}
        </button>
      }
    >
      <StatStrip>
        <Stat label="Zones cut off" value={cutOff.length} sub={cutOff.length ? "no viable route in" : "all zones reachable"} tone={cutOff.length ? "red" : "green"} />
        <Stat label="Critical gaps" value={critical.length} sub={`${supplyGaps.length} tracked in total`} tone={critical.length ? "amber" : "green"} />
        <Stat label="Lowest stock" value={soonest ? (soonest.days < 1 ? "<1" : soonest.days.toFixed(1)) : "—"} unit={soonest ? "days" : undefined} sub={soonest?.zone} tone={soonest && soonest.days <= 3 ? "red" : "teal"} />
        <Stat label="Disrupted segments" value={disruptedSegments} sub={`across ${bottlenecks.length} corridor${bottlenecks.length === 1 ? "" : "s"}`} tone={disruptedSegments ? "amber" : "green"} />
      </StatStrip>

      <div className="flex flex-col gap-5">
        <div className="grid min-h-0 grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="h-[420px]"><SupplyGapPanel gaps={supplyGaps} /></div>
          <div className="h-[420px]"><BottleneckPanel bottlenecks={bottlenecks} /></div>
        </div>
        <DistrictConnectivityPanel />
        <BridgePanel />
        <PredictionRefresh />
      </div>
    </PageShell>
  );
}