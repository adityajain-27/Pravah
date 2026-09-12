"use client";

import { useMemo } from "react";
import { useDashboardStore } from "@/store/dashboardStore";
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

// Every number here comes straight off /disruptions, /alerts, /field-reports
// and /vehicles. Network-resilience and isolated-node scores were fake
// FastAPI digital-twin fields — there is no real equivalent yet (Phase 2),
// so they're gone rather than shown against nothing.
export function TopMetrics() {
  const disruptions = useDashboardStore((s) => s.disruptions);
  const alerts = useDashboardStore((s) => s.alerts);
  const fieldReports = useDashboardStore((s) => s.fieldReports);
  const vehicles = useDashboardStore((s) => s.vehicles);

  const stats = useMemo(() => {
    const active = disruptions.filter((d) => d.status === "active").length;
    const critical = disruptions.filter((d) => d.severity === "critical").length;
    const pendingReports = fieldReports.filter((f) => f.status === "pending").length;
    return { active, critical, pendingReports };
  }, [disruptions, fieldReports]);

  return (
    <div className="glass-panel-light flex items-stretch divide-x divide-neutral-100 rounded-2xl overflow-x-auto">
      <Metric icon={<IconTriangleAlert className="h-4 w-4" />} label="Active disruptions" value={String(stats.active)} sub={stats.critical ? `${stats.critical} critical` : undefined} />
      <Metric icon={<IconGauge className="h-4 w-4" />} label="Live alerts" value={String(alerts.length)} />
      <Metric icon={<IconRoute className="h-4 w-4" />} label="Reports pending review" value={String(stats.pendingReports)} />
      <Metric icon={<IconTruck className="h-4 w-4" />} label="Fleet size" value={String(vehicles.length)} />
    </div>
  );
}
