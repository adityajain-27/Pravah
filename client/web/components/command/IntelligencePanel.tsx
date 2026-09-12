"use client";

import { useCommandCenterStore } from "@/store/commandCenterStore";
import { IconSparkles, IconSignal } from "@/components/command/icons";

function Bar({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[11px] text-neutral-500">
        <span>{label}</span>
        <span className="font-medium text-neutral-700">{Math.round(value)}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
        <div
          className={`h-full rounded-full ${value > 70 ? "bg-teal-500" : value > 40 ? "bg-amber-500" : "bg-red-500"}`}
          style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
        />
      </div>
    </div>
  );
}

export function IntelligencePanel() {
  const resilience = useCommandCenterStore((s) => s.resilience);
  const isolatedNodes = useCommandCenterStore((s) => s.isolatedNodes);
  const alerts = useCommandCenterStore((s) => s.alerts);

  return (
    <div className="glass-panel-light flex h-full flex-col overflow-hidden rounded-2xl">
      <div className="scrollbar-thin flex-1 overflow-y-auto">
        <div className="border-b border-neutral-100 px-4 py-3.5">
          <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-neutral-900">
            <IconSparkles className="h-3.5 w-3.5 text-teal-600" />
            Network resilience
          </h2>
        </div>
        {resilience ? (
          <div className="flex flex-col gap-3 px-4 py-3.5">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[22px] font-bold text-neutral-900">{Math.round(resilience.resilience_after)}</span>
              <span className="text-[11px] text-neutral-400">/ 100</span>
              {resilience.resilience_change !== 0 && (
                <span className={`ml-1 text-[11px] font-medium ${resilience.resilience_change < 0 ? "text-red-500" : "text-emerald-500"}`}>
                  {resilience.resilience_change > 0 ? "+" : ""}
                  {resilience.resilience_change.toFixed(1)}
                </span>
              )}
            </div>
            <Bar label="Connectivity" value={resilience.connectivity_subscore} />
            <Bar label="Redundancy" value={resilience.redundancy_subscore} />
            <Bar label="Facility access" value={resilience.facility_access_subscore} />
            <Bar label="Supply access" value={resilience.supply_access_subscore} />
            {resilience.explanation && (
              <p className="mt-1 text-[11px] leading-snug text-neutral-400">{resilience.explanation}</p>
            )}
          </div>
        ) : (
          <div className="px-4 py-6 text-center text-[12px] text-neutral-400">Loading network state…</div>
        )}

        <div className="border-y border-neutral-100 px-4 py-3.5">
          <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-neutral-900">
            <IconSignal className="h-3.5 w-3.5 text-neutral-400" />
            Isolated nodes ({isolatedNodes?.isolated_nodes_count ?? 0})
          </h2>
        </div>
        <ul className="flex flex-col gap-1 px-3 py-3">
          {(isolatedNodes?.details ?? []).length === 0 && (
            <li className="px-2 py-3 text-center text-[11.5px] text-neutral-400">No isolated nodes right now.</li>
          )}
          {isolatedNodes?.details.map((n) => (
            <li key={n.node_id} className="flex items-center justify-between rounded-lg px-2 py-1.5 text-[12px] text-neutral-600">
              <span className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                {n.name}
              </span>
              <span className="text-neutral-400">{n.district}</span>
            </li>
          ))}
        </ul>

        {alerts.length > 0 && (
          <>
            <div className="border-y border-neutral-100 px-4 py-3.5">
              <h2 className="text-[13px] font-semibold text-neutral-900">Recent alerts</h2>
            </div>
            <ul className="flex flex-col gap-1 px-3 py-3">
              {alerts.slice(0, 6).map((a) => (
                <li key={a.alert_id} className="rounded-lg bg-neutral-50/60 px-2.5 py-2 text-[11.5px] text-neutral-600">
                  {a.title}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
