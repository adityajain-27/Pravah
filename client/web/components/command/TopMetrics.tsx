"use client";

import { useMemo } from "react";
import { useCommandCenterStore } from "@/store/commandCenterStore";
import { IconRoute, IconTriangleAlert, IconTruck, IconGauge } from "@/components/marketing/icons";

function Metric({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="flex items-center gap-3 px-5 py-3 first:pl-6 last:pr-6">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-600">
        {icon}
      </span>
      <div className="leading-tight">
        <div className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">{label}</div>
        <div className="text-[17px] font-semibold text-neutral-900">
          {value}
          {sub && <span className="ml-1.5 text-[12px] font-medium text-neutral-400">{sub}</span>}
        </div>
      </div>
    </div>
  );
}

export function TopMetrics() {
  const incidents = useCommandCenterStore((s) => s.incidents);
  const vehicles = useCommandCenterStore((s) => s.vehicles);
  const resilience = useCommandCenterStore((s) => s.resilience);
  const isolatedNodes = useCommandCenterStore((s) => s.isolatedNodes);

  const stats = useMemo(() => {
    const active = incidents.filter((i) => i.status !== "RESOLVED").length;
    const critical = incidents.filter((i) => i.severity === "CRITICAL").length;
    const enRoute = vehicles.filter((v) => v.status !== "ARRIVED").length;
    return { active, critical, enRoute };
  }, [incidents, vehicles]);

  return (
    <div className="glass-panel-light flex items-stretch divide-x divide-neutral-100 rounded-2xl overflow-x-auto">
      <Metric icon={<IconTriangleAlert className="h-4 w-4" />} label="Active disruptions" value={String(stats.active)} sub={stats.critical ? `${stats.critical} critical` : undefined} />
      <Metric icon={<IconGauge className="h-4 w-4" />} label="Network resilience" value={resilience ? `${Math.round(resilience.resilience_after)}` : "—"} />
      <Metric icon={<IconRoute className="h-4 w-4" />} label="Isolated nodes" value={String(isolatedNodes?.isolated_nodes_count ?? 0)} />
      <Metric icon={<IconTruck className="h-4 w-4" />} label="Convoys in motion" value={String(stats.enRoute)} />
    </div>
  );
}
