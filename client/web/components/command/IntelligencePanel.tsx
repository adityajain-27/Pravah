"use client";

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

  const pending = fieldReports.filter((f) => f.status === "pending");

  // Keep only active alerts whose expiry is in the future, with the most recent alert first
  const now = Date.now();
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
      <div className="glass-panel-light flex h-full flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div data-lenis-prevent className="scrollbar-thin flex-1 overflow-y-auto">
          <div className="sticky top-0 z-10 border-b border-slate-100 bg-slate-50/90 backdrop-blur-sm px-3 py-2">
            <h2 className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-900">
              <IconSparkles className="h-3 w-3 text-teal-600" />
              Recent alerts
            </h2>
          </div>
          <ul className="flex flex-col gap-1 px-2 py-2">
            {activeAlerts.length === 0 && (
              <li className="px-2 py-4 text-center text-[11px] text-slate-400">No active alerts right now.</li>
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
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-semibold capitalize text-slate-800 group-hover:text-slate-950">
                        {label.replace(/_/g, " ")}
                      </span>
                      <span
                        className={`inline-flex items-center rounded px-1 py-0.2 text-[8.5px] font-semibold uppercase tracking-wide border ${
                          isSachet
                            ? "bg-teal-50 text-teal-700 border-teal-200/60"
                            : "bg-purple-50 text-purple-700 border-purple-200/60"
                        }`}
                      >
                        {tag}
                      </span>
                      <span className="text-slate-400">· {a.severity}</span>
                      {a.zone_name != null ? (
                        <span className="text-slate-400">· {a.zone_name}</span>
                      ) : (
                        a.zone_id != null && <span className="text-slate-400">· zone {a.zone_id}</span>
                      )}
                    </div>
                    {detailText && (
                      <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-slate-500 group-hover:text-slate-700">
                        {detailText}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-400">{timeAgo(a.created_at)}</span>
                </div>
              );

              return (
                <li key={a.alert_id}>
                  <button
                    type="button"
                    onClick={() => selectAlert(isSelected ? null : a)}
                    className={`group w-full rounded-lg p-2 text-left text-[11px] transition-all cursor-pointer border ${
                      isSelected
                        ? "border-teal-400 bg-teal-50/80 ring-1 ring-teal-400 text-slate-900"
                        : "border-slate-200/60 bg-slate-50/50 hover:bg-slate-100/70 hover:border-slate-300 text-slate-700"
                    }`}
                  >
                    {content}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="sticky top-0 z-10 border-y border-slate-100 bg-slate-50/90 backdrop-blur-sm px-3 py-2">
            <h2 className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-900">
              <IconSignal className="h-3 w-3 text-slate-400" />
              Reports awaiting review ({pendingCount})
            </h2>
          </div>
          <ul className="flex flex-col gap-1 px-2 py-2">
            {pending.length === 0 && (
              <li className="px-2 py-3 text-center text-[11px] text-slate-400">Nothing pending.</li>
            )}
            {pending.slice(0, 8).map((f) => (
              <li key={f.report_id} className="flex items-center justify-between rounded-lg border border-slate-200/50 bg-slate-50/40 px-2.5 py-1.5 text-[11px] text-slate-700">
                <span className="flex items-center gap-1.5 capitalize font-medium">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  {f.type.replace(/_/g, " ")}
                </span>
                <span className="text-[10px] font-semibold uppercase text-slate-400">{f.severity}</span>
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
