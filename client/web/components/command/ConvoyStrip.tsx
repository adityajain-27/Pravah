"use client";

import { useDashboardStore } from "@/store/dashboardStore";
import { IconTruck } from "@/components/marketing/icons";

// GET /vehicles returns the fleet roster (server/src/modules/vehicles) —
// it has no live lat/lon or progress/ETA. Those fields were invented for
// the old FastAPI digital-twin mock. Live position only exists per-trip,
// over the socket ("gps:update", after joinTrip()) — wiring a live convoy
// map here is a Phase 3 item once a trip is selected, not something this
// strip can show for the whole fleet at once without fabricating data.
export function ConvoyStrip() {
  const vehicles = useDashboardStore((s) => s.vehicles);

  return (
    <div className="glass-panel-light flex items-center gap-3 rounded-2xl px-3 py-3">
      <div className="shrink-0 px-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
        Fleet ({vehicles.length})
      </div>
      <div className="scrollbar-thin flex flex-1 gap-3 overflow-x-auto pb-0.5">
        {vehicles.length === 0 && (
          <span className="px-2 text-[12px] text-neutral-400">No vehicles registered, or none visible to your role.</span>
        )}
        {vehicles.map((v) => (
          <div key={v.vehicle_id} className="w-[220px] shrink-0 rounded-xl border border-neutral-100 bg-white px-3.5 py-3 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[12px] font-semibold text-neutral-800">
                <IconTruck className="h-3.5 w-3.5 text-neutral-400" />
                {v.reg_no ?? v.vehicle_id}
              </span>
              <span className="text-[10.5px] font-semibold uppercase tracking-wide text-neutral-500">
                {(v.status ?? "unknown").replace(/_/g, " ").toLowerCase()}
              </span>
            </div>
            <p className="mt-1.5 truncate text-[11px] text-neutral-400">{v.type?.replace(/_/g, " ") ?? "—"}</p>
            <p className="truncate text-[11px] text-neutral-400">
              {v.current_driver ? v.current_driver.name : "Unassigned"}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
