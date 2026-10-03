"use client";

import { useDashboardStore } from "@/store/dashboardStore";
import { IconSparkles, IconSignal } from "@/components/command/icons";
import { timeAgo } from "@/lib/format";

// Network-resilience score and isolated-node count were fake FastAPI
// digital-twin fields (GET /digital-twin/resilience, /isolated-nodes) —
// there is no real backend equivalent yet. Rather than show a
// resilience number computed from nothing, this panel surfaces what the
// real backend actually has right now: live alerts and the field-report
// queue. A connectivity/resilience layer is a Phase 2 backend item.
export function IntelligencePanel() {
  const alerts = useDashboardStore((s) => s.alerts);
  const fieldReports = useDashboardStore((s) => s.fieldReports);
  const selectedDisruptionId = useDashboardStore((s) => s.selectedDisruptionId);
  const selectDisruption = useDashboardStore((s) => s.selectDisruption);
  // The heading count is the server's, since fieldReports now holds whatever
  // filter the verification queue last set — the loaded page may contain no
  // pending rows at all while pending reports exist.
  const pendingCount = useDashboardStore((s) => s.pendingReportCount);

  const pending = fieldReports.filter((f) => f.status === "pending");

  return (
    <div className="glass-panel-light flex h-full flex-col overflow-hidden rounded-2xl">
      <div className="scrollbar-thin flex-1 overflow-y-auto">
        <div className="border-b border-neutral-100 px-4 py-3.5">
          <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-neutral-900">
            <IconSparkles className="h-3.5 w-3.5 text-teal-600" />
            Recent alerts
          </h2>
        </div>
        <ul className="flex flex-col gap-1 px-3 py-3">
          {alerts.length === 0 && (
            <li className="px-2 py-3 text-center text-[11.5px] text-neutral-400">No alerts right now.</li>
          )}
          {alerts.slice(0, 8).map((a) => {
            // disruption_type is the real hazard (landslide/flood/road_damage/...);
            // a.type is the coarse routing bucket (high_risk/blocked_road/delay/
            // district_cutoff) and only shown when there's no linked disruption
            // to describe it better — otherwise every hazard in that bucket
            // reads identically.
            const label = a.disruption_type ?? a.type;
            // Only clickable when there's a disruption to open — an
            // ML-ingested alert with no disruption_id has nothing for
            // IntelligenceDrawer to show, so it stays a plain row instead
            // of a dead-end button. Same mechanism EventStream already
            // uses (dashboardStore.selectDisruption), so clicking here
            // opens the exact same detail drawer.
            const clickable = a.disruption_id != null;
            const isSelected = clickable && a.disruption_id === selectedDisruptionId;
            // disruption_title/description only exist for SACHET/IMD-sourced
            // disruptions (the CAP headline/description) — most map-click and
            // field-report disruptions have neither, so both are optional.
            const detailText = a.disruption_title ?? a.disruption_description;
            const content = (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <span>
                    <span className="font-medium capitalize text-neutral-800">{label.replace(/_/g, " ")}</span>
                    <span className="ml-1.5 text-neutral-400">· {a.severity}</span>
                    {a.zone_name != null ? (
                      <span className="ml-1.5 text-neutral-400">· {a.zone_name}</span>
                    ) : (
                      a.zone_id != null && <span className="ml-1.5 text-neutral-400">· zone {a.zone_id}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-[10.5px] text-neutral-400">{timeAgo(a.created_at)}</span>
                </div>
                {detailText && (
                  <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-neutral-500">{detailText}</p>
                )}
              </>
            );
            if (!clickable) {
              return (
                <li key={a.alert_id} className="rounded-lg bg-neutral-50/60 px-2.5 py-2 text-[11.5px] text-neutral-600">
                  {content}
                </li>
              );
            }
            return (
              <li key={a.alert_id}>
                <button
                  onClick={() => selectDisruption(isSelected ? null : a.disruption_id)}
                  className={`w-full rounded-lg px-2.5 py-2 text-left text-[11.5px] transition-colors ${
                    isSelected ? "bg-teal-50 text-neutral-700" : "bg-neutral-50/60 text-neutral-600 hover:bg-neutral-100"
                  }`}
                >
                  {content}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="border-y border-neutral-100 px-4 py-3.5">
          <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-neutral-900">
            <IconSignal className="h-3.5 w-3.5 text-neutral-400" />
            Reports awaiting review ({pendingCount})
          </h2>
        </div>
        <ul className="flex flex-col gap-1 px-3 py-3">
          {pending.length === 0 && (
            <li className="px-2 py-3 text-center text-[11.5px] text-neutral-400">Nothing pending.</li>
          )}
          {pending.slice(0, 8).map((f) => (
            <li key={f.report_id} className="flex items-center justify-between rounded-lg px-2 py-1.5 text-[12px] text-neutral-600">
              <span className="flex items-center gap-2 capitalize">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                {f.type.replace(/_/g, " ")}
              </span>
              <span className="text-neutral-400">{f.severity}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
