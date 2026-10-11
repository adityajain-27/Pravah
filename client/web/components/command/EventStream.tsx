"use client";

import { useDashboardStore } from "@/store/dashboardStore";
import type { Disruption, Severity } from "@/lib/types/api";
import { IconTriangleAlert, IconDroplets, IconRoute } from "@/components/marketing/icons";

const KIND_ICON: Partial<Record<Disruption["type"], React.ReactNode>> = {
  landslide: <IconTriangleAlert className="h-3.5 w-3.5" />,
  flood: <IconDroplets className="h-3.5 w-3.5" />,
};

const SEVERITY_STYLE: Record<Severity, string> = {
  unknown: "bg-neutral-100 text-neutral-500 ring-neutral-200",
  low: "bg-sky-50 text-sky-600 ring-sky-100",
  medium: "bg-amber-50 text-amber-600 ring-amber-100",
  high: "bg-orange-50 text-orange-600 ring-orange-100",
  critical: "bg-red-50 text-red-600 ring-red-100",
};

function timeAgo(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m ago`;
}

export function EventStream() {
  const disruptions = useDashboardStore((s) => s.disruptions);
  const selectedId = useDashboardStore((s) => s.selectedDisruptionId);
  const selectDisruption = useDashboardStore((s) => s.selectDisruption);

  return (
    <div className="glass-panel-light flex h-full flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-3 py-2">
        <h2 className="text-[12px] font-semibold text-slate-900">Live event stream</h2>
        <span className="flex items-center gap-1.5 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-700 ring-1 ring-inset ring-teal-600/20">
          <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-teal-500" />
          {disruptions.length} active
        </span>
      </div>
      <div data-lenis-prevent className="scrollbar-thin flex-1 overflow-y-auto p-2">
        <ul className="flex flex-col gap-1.5">
          {disruptions.length === 0 && (
            <li className="px-3 py-6 text-center text-[11.5px] text-slate-400">No active disruptions.</li>
          )}
          {disruptions.map((d) => {
            const isSelected = d.disruption_id === selectedId;
            return (
              <li key={d.disruption_id}>
                <button
                  onClick={() => selectDisruption(isSelected ? null : d.disruption_id)}
                  className={`w-full rounded-lg border p-2 text-left transition-all ${
                    isSelected
                      ? "border-teal-400 bg-teal-50/80 shadow-sm ring-1 ring-teal-400"
                      : "border-slate-200/70 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 text-slate-900">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-600">
                        {KIND_ICON[d.type] ?? <IconRoute className="h-3 w-3" />}
                      </span>
                      <span className="text-[11.5px] font-semibold capitalize leading-snug">
                        {d.type.replace(/_/g, " ")}
                      </span>
                    </div>
                    <span className={`shrink-0 rounded-full px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wider ring-1 ring-inset ${SEVERITY_STYLE[d.severity]}`}>
                      {d.severity}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10.5px] text-slate-500">
                    <span className="font-medium">
                      {d.zone_name ?? (d.zone_id != null ? `Zone ${d.zone_id}` : "Unzoned")} · {d.status}
                    </span>
                    <span className="text-slate-400">{timeAgo(d.started_at)}</span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
