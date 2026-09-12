"use client";

import { useState } from "react";
import { useDashboardStore, selectDisruptionById } from "@/store/dashboardStore";
import { pointCoords } from "@/lib/types/api";
import { IconX } from "@/components/command/icons";
import { IconClock, IconGauge, IconMapPin, IconShieldCheck } from "@/components/marketing/icons";

// Recommend-intervention was a fake FastAPI digital-twin call
// (/digital-twin/recommend-intervention) with no real backend equivalent —
// dropped rather than faked. What's real: PATCH /disruptions/:id/status,
// restricted to DISRUPTION_MANAGERS (admin/state_officer/district_officer/
// pwd_engineer) — see incidents.routes.js.
export function IntelligenceDrawer() {
  const disruptions = useDashboardStore((s) => s.disruptions);
  const selectedId = useDashboardStore((s) => s.selectedDisruptionId);
  const selectDisruption = useDashboardStore((s) => s.selectDisruption);
  const updateDisruptionStatus = useDashboardStore((s) => s.updateDisruptionStatus);

  const [busy, setBusy] = useState(false);

  const disruption = selectDisruptionById(disruptions, selectedId);
  if (!disruption) return null;

  const coords = pointCoords(disruption.geom);

  const setStatus = async (status: "monitoring" | "resolved") => {
    setBusy(true);
    try {
      await updateDisruptionStatus(disruption.disruption_id, status);
      selectDisruption(null);
    } catch (e) {
      console.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    // absolute, not fixed: the parent in command-center/page.tsx is the
    // content area below CommandNav, so the drawer can't ride up over the
    // nav without hardcoding its height. z-[1100] clears the Leaflet
    // controls (CommandMapView.tsx uses z-[1000]), which would otherwise
    // paint on top of this — the map's grid cell makes no stacking context.
    <div className="absolute inset-0 z-[1100] flex justify-end">
      {/* Scrim: dims the page so panel text can't be read through, and
          gives click-outside-to-close. */}
      <div
        className="absolute inset-0 bg-neutral-900/15"
        onClick={() => selectDisruption(null)}
        aria-hidden
      />
      {/* Solid white, not glass-panel-light — at 0.86 alpha the
          IntelligencePanel rows behind bled through and made the stat
          values unreadable. */}
      <div className="relative m-4 flex w-[360px] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_16px_48px_-20px_rgba(15,35,30,0.35)] ring-1 ring-neutral-200" role="dialog" aria-label="Disruption detail">
        <div className="flex items-start justify-between border-b border-neutral-100 px-4 py-3.5">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">
              {disruption.type.replace(/_/g, " ")}
            </div>
            <h3 className="mt-0.5 text-[14px] font-semibold leading-snug text-neutral-900">
              Disruption #{disruption.disruption_id}
            </h3>
          </div>
          <button onClick={() => selectDisruption(null)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900">
            <IconX className="h-4 w-4" />
          </button>
        </div>

        <div className="scrollbar-thin flex-1 overflow-y-auto px-4 py-4">
          <dl className="grid grid-cols-2 gap-3 text-[12px]">
            <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
              <dt className="flex items-center gap-1 text-neutral-400"><IconGauge className="h-3 w-3" /> Confidence</dt>
              <dd className="mt-1 text-[15px] font-semibold text-teal-600">
                {disruption.confidence != null ? `${Math.round(disruption.confidence * 100)}%` : "—"}
              </dd>
            </div>
            <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
              <dt className="flex items-center gap-1 text-neutral-400"><IconClock className="h-3 w-3" /> Started</dt>
              <dd className="mt-1 text-[15px] font-semibold text-neutral-900">{new Date(disruption.started_at).toLocaleTimeString()}</dd>
            </div>
            <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
              <dt className="flex items-center gap-1 text-neutral-400"><IconMapPin className="h-3 w-3" /> Location</dt>
              <dd className="mt-1 text-[13px] font-semibold text-neutral-900">
                {coords ? `${coords.lat.toFixed(3)}, ${coords.lon.toFixed(3)}` : "—"}
              </dd>
            </div>
            <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
              <dt className="flex items-center gap-1 text-neutral-400"><IconShieldCheck className="h-3 w-3" /> Status</dt>
              <dd className="mt-1 text-[15px] font-semibold capitalize text-neutral-900">{disruption.status}</dd>
            </div>
          </dl>

          {disruption.affected_segment_ids.length > 0 && (
            <p className="mt-4 text-[11.5px] text-neutral-400">
              {disruption.affected_segment_ids.length} affected road segment{disruption.affected_segment_ids.length === 1 ? "" : "s"}.
            </p>
          )}
        </div>

        <div className="flex gap-2 border-t border-neutral-100 px-4 py-3">
          <button
            disabled={busy || disruption.status === "monitoring"}
            onClick={() => setStatus("monitoring")}
            className="flex-1 rounded-full bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50"
          >
            Mark monitoring
          </button>
          <button
            disabled={busy || disruption.status === "resolved"}
            onClick={() => setStatus("resolved")}
            className="flex-1 rounded-full bg-teal-600 px-3 py-2 text-[12px] font-semibold text-white hover:bg-teal-500 disabled:opacity-50"
          >
            Mark resolved
          </button>
        </div>
      </div>
    </div>
  );
}
