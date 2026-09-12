"use client";

import { useCommandCenterStore } from "@/store/commandCenterStore";
import { IconTruck } from "@/components/marketing/icons";

export function ConvoyStrip() {
  const vehicles = useCommandCenterStore((s) => s.vehicles);

  return (
    <div className="glass-panel-light flex items-center gap-3 rounded-2xl px-3 py-3">
      <div className="shrink-0 px-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
        Convoys
      </div>
      <div className="scrollbar-thin flex flex-1 gap-3 overflow-x-auto pb-0.5">
        {vehicles.length === 0 && (
          <span className="px-2 text-[12px] text-neutral-400">No live vehicle telemetry.</span>
        )}
        {vehicles.map((v) => (
          <div key={v.vehicle_id} className="w-[220px] shrink-0 rounded-xl border border-neutral-100 bg-white px-3.5 py-3 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[12px] font-semibold text-neutral-800">
                <IconTruck className="h-3.5 w-3.5 text-neutral-400" />
                {v.vehicle_id}
              </span>
              <span className={`text-[10.5px] font-semibold uppercase tracking-wide ${v.status === "REROUTING" ? "text-amber-600" : v.is_emergency ? "text-red-600" : "text-teal-600"}`}>
                {v.status.replace(/_/g, " ").toLowerCase()}
              </span>
            </div>
            <p className="mt-1.5 truncate text-[11px] text-neutral-400">{v.cargo_description}</p>
            <p className="truncate text-[11px] text-neutral-400">
              {v.origin.replace("NODE_", "")} <span className="text-neutral-300">→</span> {v.destination.replace("NODE_", "")}
            </p>
            <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-neutral-100">
              <div className="h-full rounded-full bg-teal-500" style={{ width: `${v.progress_pct}%` }} />
            </div>
            <div className="mt-1 flex items-center justify-between text-[10.5px] text-neutral-400">
              <span>{Math.round(v.progress_pct)}% underway</span>
              <span>{v.eta_minutes != null ? `ETA ${Math.round(v.eta_minutes)}m` : "—"}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
