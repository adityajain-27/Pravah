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
    <div className="ix-surface flex h-full flex-col overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3.5">
        <h2 className="text-[13px] font-semibold text-neutral-900">Live event stream</h2>
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-teal-600">
          <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-teal-500" />
          {disruptions.length} active
        </span>
      </div>
      <div className="scrollbar-thin flex-1 overflow-y-auto overscroll-contain px-2.5 py-2.5" data-lenis-prevent>
        <ul className="flex flex-col gap-1.5">
          {disruptions.length === 0 && (
            <li className="px-3 py-6 text-center text-[12px] text-neutral-400">No active disruptions.</li>
          )}
          {disruptions.map((d) => {
            const isSelected = d.disruption_id === selectedId;
            return (
              <li key={d.disruption_id}>
                <button
                  onClick={() => selectDisruption(isSelected ? null : d.disruption_id)}
                  className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    isSelected ? "border-teal-200 bg-teal-50/70" : "border-neutral-100 bg-white hover:border-neutral-200 hover:bg-neutral-50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-neutral-800">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-500">
                        {KIND_ICON[d.type] ?? <IconRoute className="h-3.5 w-3.5" />}
                      </span>
                      <span className="text-[13px] font-medium capitalize leading-tight">
                        {d.type.replace(/_/g, " ")}
                      </span>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${SEVERITY_STYLE[d.severity]}`}>
                      {d.severity}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between pl-8 text-[11px] text-neutral-400">
                    <span>
                      {d.zone_name ?? (d.zone_id != null ? `Zone ${d.zone_id}` : "Unzoned")} · {d.status}
                    </span>
                    <span>{timeAgo(d.started_at)}</span>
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