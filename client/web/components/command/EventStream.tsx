"use client";

import { useCommandCenterStore } from "@/store/commandCenterStore";
import type { DisruptionIncident, SeverityLevel } from "@/lib/types/api";
import { IconTriangleAlert, IconDroplets, IconRoute } from "@/components/marketing/icons";

const KIND_ICON: Partial<Record<DisruptionIncident["primary_incident_type"], React.ReactNode>> = {
  LANDSLIDE: <IconTriangleAlert className="h-3.5 w-3.5" />,
  FLOOD: <IconDroplets className="h-3.5 w-3.5" />,
};

const SEVERITY_STYLE: Record<SeverityLevel, string> = {
  LOW: "bg-sky-50 text-sky-600 ring-sky-100",
  MODERATE: "bg-amber-50 text-amber-600 ring-amber-100",
  HIGH: "bg-orange-50 text-orange-600 ring-orange-100",
  CRITICAL: "bg-red-50 text-red-600 ring-red-100",
};

function timeAgo(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m ago`;
}

export function EventStream() {
  const incidents = useCommandCenterStore((s) => s.incidents);
  const selectedId = useCommandCenterStore((s) => s.selectedIncidentId);
  const selectIncident = useCommandCenterStore((s) => s.selectIncident);

  return (
    <div className="glass-panel-light flex h-full flex-col overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3.5">
        <h2 className="text-[13px] font-semibold text-neutral-900">Live event stream</h2>
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-teal-600">
          <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-teal-500" />
          {incidents.length} incidents
        </span>
      </div>
      <div className="scrollbar-thin flex-1 overflow-y-auto px-2.5 py-2.5">
        <ul className="flex flex-col gap-1.5">
          {incidents.length === 0 && (
            <li className="px-3 py-6 text-center text-[12px] text-neutral-400">No active incidents.</li>
          )}
          {incidents.map((inc) => {
            const isSelected = inc.incident_id === selectedId;
            return (
              <li key={inc.incident_id}>
                <button
                  onClick={() => selectIncident(isSelected ? null : inc.incident_id)}
                  className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    isSelected ? "border-teal-200 bg-teal-50/70" : "border-neutral-100 bg-white hover:border-neutral-200 hover:bg-neutral-50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-neutral-800">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-500">
                        {KIND_ICON[inc.primary_incident_type] ?? <IconRoute className="h-3.5 w-3.5" />}
                      </span>
                      <span className="text-[13px] font-medium leading-tight">
                        {inc.road_name ?? inc.primary_incident_type.replace(/_/g, " ")}
                      </span>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${SEVERITY_STYLE[inc.severity]}`}>
                      {inc.severity}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between pl-8 text-[11px] text-neutral-400">
                    <span>{inc.district ?? "Unknown district"} · {inc.verification_status}</span>
                    <span>{timeAgo(inc.first_reported_at)}</span>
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
