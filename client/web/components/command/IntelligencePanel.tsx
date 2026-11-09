"use client";

import { useEffect, useState } from "react";
import { useDashboardStore } from "@/store/dashboardStore";
import { IconSparkles, IconSignal } from "@/components/command/icons";
import { timeAgo } from "@/lib/format";
import { AlertDetailDialog } from "@/components/command/AlertDetailDialog";

// Network-resilience score and isolated-node count were fake FastAPI
// digital-twin fields (GET /digital-twin/resilience, /isolated-nodes) —
// there is no real backend equivalent yet. Rather than show a
// resilience number computed from nothing, this panel surfaces what the
// real backend actually has right now: live alerts and the field-report
// queue. A connectivity/resilience layer is a Phase 2 backend item.
export function IntelligencePanel() {
  const alerts = useDashboardStore((s) => s.alerts);
  const selectedAlert = useDashboardStore((s) => s.selectedAlert);
  const selectAlert = useDashboardStore((s) => s.selectAlert);
  const fieldReports = useDashboardStore((s) => s.fieldReports);
  const selectDisruption = useDashboardStore((s) => s.selectDisruption);
  // The heading count is the server's, since fieldReports now holds whatever
  // filter the verification queue last set — the loaded page may contain no
  // pending rows at all while pending reports exist.
  const pendingCount = useDashboardStore((s) => s.pendingReportCount);

  // Ticks once a minute so alerts drop off as they expire.
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const pending = fieldReports.filter((f) => f.status === "pending");

  // Keep only active alerts whose expiry is in the future, with the most recent alert first
  const now = tick;
  const activeAlerts = [...alerts]
    .filter((a) => {
      const exp = a.expires_at || a.expires || a.disruption_expected_clear_at;
      if (!exp) return true;
      const t = new Date(exp).getTime();
      return isNaN(t) || t > now;
    })
    .sort((a, b) => {
      const tA = new Date(a.created_at || a.effective || a.disruption_started_at || 0).getTime();
      const tB = new Date(b.created_at || b.effective || b.disruption_started_at || 0).getTime();
      return tB - tA;
    });

  return (
    <>
      <div className="ix-surface flex h-full flex-col overflow-hidden rounded-2xl">
        <div className="scrollbar-thin flex-1 overflow-y-auto overscroll-contain" data-lenis-prevent>
          <div className="border-b border-neutral-100 px-4 py-3.5">
            <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-neutral-900">
              <IconSparkles className="h-3.5 w-3.5 text-teal-600" />
              Recent alerts
            </h2>
          </div>
          <ul className="flex flex-col gap-1 px-3 py-3">
            {activeAlerts.length === 0 && (
              <li className="px-2 py-3 text-center text-[11.5px] text-neutral-400">No active alerts right now.</li>
            )}
            {activeAlerts.slice(0, 8).map((a) => {
              // disruption_type is the real hazard (landslide/flood/road_damage/...);
              // a.type is the coarse routing bucket (high_risk/blocked_road/delay/
              // district_cutoff) and only shown when there's no linked disruption
              // to describe it better — otherwise every hazard in that bucket
              // reads identically.
              const label = a.disruption_type ?? a.type;
              const isSelected = selectedAlert?.alert_id === a.alert_id;
              const detailText = a.headline ?? a.description ?? a.disruption_title ?? a.disruption_description;
              const tag = (a.source ?? a.tag ?? "sachet").toLowerCase();
              const isSachet = tag === "sachet";

              const content = (
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium capitalize text-neutral-800 group-hover:text-neutral-950">
                        {label.replace(/_/g, " ")}
                      </span>
                      <span
                        className={`inline-flex items-center rounded px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide border ${
                          isSachet
                            ? "bg-teal-50 text-teal-700 border-teal-200/60"
                            : "bg-purple-50 text-purple-700 border-purple-200/60"
                        }`}
                      >
                        {tag}
                      </span>
                      <span className="text-neutral-400">· {a.severity}</span>
                      {a.zone_name != null ? (
                        <span className="text-neutral-400">· {a.zone_name}</span>
                      ) : (
                        a.zone_id != null && <span className="text-neutral-400">· zone {a.zone_id}</span>
                      )}
                    </div>
                    {detailText && (
                      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-neutral-500 group-hover:text-neutral-700">
                        {detailText}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 text-[10.5px] text-neutral-400">{timeAgo(a.created_at)}</span>
                </div>
              );

              return (
                <li key={a.alert_id}>
                  <button
                    type="button"
                    onClick={() => selectAlert(isSelected ? null : a)}
                    className={`group w-full rounded-lg px-2.5 py-2 text-left text-[11.5px] transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-teal-50 text-neutral-800 ring-1 ring-teal-300"
                        : "bg-neutral-50/60 text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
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

      <AlertDetailDialog
        alert={selectedAlert}
        onClose={() => selectAlert(null)}
        onSelectDisruption={(disruptionId) => selectDisruption(disruptionId)}
      />
    </>
  );
}