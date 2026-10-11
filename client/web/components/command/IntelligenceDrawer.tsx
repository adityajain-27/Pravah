"use client";

import { useState } from "react";
import { useDashboardStore, selectDisruptionById } from "@/store/dashboardStore";
import { pointCoords } from "@/lib/types/api";
import { addDisruptionEvidence } from "@/lib/api/incidents";
import { ConfidenceBreakdown } from "@/components/command/ConfidenceBreakdown";
import { EvidenceLedger } from "@/components/command/EvidenceLedger";
import { num, pct, timeAgo, titleize, SEVERITY_CHIP } from "@/lib/format";
import { IconX } from "@/components/command/icons";
import { IconClock, IconGauge, IconMapPin, IconTruck } from "@/components/marketing/icons";

// Recommend-intervention was a fake FastAPI digital-twin call
// (/digital-twin/recommend-intervention) with no real backend equivalent —
// dropped rather than faked. What IS real and now shown here: the evidence
// ledger and confidence_breakdown from GET /disruptions/:id, the affected
// live trips from GET /disruptions/:id/impact, officer evidence via
// POST /disruptions/:id/evidence, and PATCH /disruptions/:id/status —
// restricted to DISRUPTION_MANAGERS (admin/state_officer/district_officer/
// pwd_engineer), see incidents.routes.js.
export function IntelligenceDrawer() {
  const disruptions = useDashboardStore((s) => s.disruptions);
  const selectedId = useDashboardStore((s) => s.selectedDisruptionId);
  const selectDisruption = useDashboardStore((s) => s.selectDisruption);
  const updateDisruptionStatus = useDashboardStore((s) => s.updateDisruptionStatus);
  const deleteDisruption = useDashboardStore((s) => s.deleteDisruption);
  const detail = useDashboardStore((s) => s.detail);
  const impact = useDashboardStore((s) => s.impact);
  const detailLoading = useDashboardStore((s) => s.detailLoading);
  const refreshDetail = useDashboardStore((s) => s.refreshDetail);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The list row is the immediate source of truth for the header (it's already
  // loaded); `detail` fills in evidence + breakdown once its fetch lands.
  const disruption = selectDisruptionById(disruptions, selectedId);
  if (!disruption) return null;

  const coords = pointCoords(disruption.geom);
  const confidence = num(detail?.confidence ?? disruption.confidence);
  const affectedTrips = impact?.affected_trips ?? [];
  const segmentCount =
    detail?.affected_segment_ids.length ?? disruption.affected_segment_ids.length;

  const setStatus = async (status: "monitoring" | "resolved") => {
    setBusy(true);
    setError(null);
    try {
      await updateDisruptionStatus(disruption.disruption_id, status);
      selectDisruption(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update status.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteDisruption(disruption.disruption_id);
      selectDisruption(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete disruption.");
    } finally {
      setBusy(false);
    }
  };

  // An officer's own on-site call, weighted by their role prior + track
  // record. Posting re-runs the confidence engine server-side, which can move
  // both the score and the affected segments' status — hence the refetch.
  const addEvidence = async (supports: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await addDisruptionEvidence(disruption.disruption_id, { source_type: "field_report", supports });
      await refreshDetail(disruption.disruption_id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add evidence.");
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
    <div className="fixed inset-0 top-14 z-[1100] flex justify-end">
      {/* Scrim: dims the page so panel text can't be read through, and
          gives click-outside-to-close. */}
      <div
        className="absolute inset-0 bg-neutral-900/20 backdrop-blur-[1px]"
        onClick={() => selectDisruption(null)}
        aria-hidden
      />
      {/* Solid white, not glass-panel-light — at 0.86 alpha the
          IntelligencePanel rows behind bled through and made the stat
          values unreadable. */}
      <div className="relative m-4 flex w-[380px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_16px_48px_-20px_rgba(15,35,30,0.35)] ring-1 ring-neutral-200" role="dialog" aria-label="Disruption detail">
        <div className="flex items-start justify-between gap-2 border-b border-neutral-100 px-4 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">
                {titleize(disruption.type)}
              </span>
              <span className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide ring-1 ring-inset ${SEVERITY_CHIP[disruption.severity]}`}>
                {disruption.severity}
              </span>
            </div>
            <h3 className="mt-0.5 text-[14px] font-semibold leading-snug text-neutral-900">
              {disruption.title || `Disruption #${disruption.disruption_id}`}
            </h3>
          </div>
          <button onClick={() => selectDisruption(null)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900" aria-label="Close">
            <IconX className="h-4 w-4" />
          </button>
        </div>

        <div className="scrollbar-thin flex-1 overflow-y-auto px-4 py-4">
          {/* Only rendered for SACHET/IMD-sourced disruptions — the CAP
              description text, i.e. what an official source actually said
              is happening (map-click/manual disruptions have no source text). */}
          {disruption.description && (
            <p className="mb-4 text-[12.5px] leading-relaxed text-neutral-600">{disruption.description}</p>
          )}

          <dl className="grid grid-cols-2 gap-2.5 text-[12px]">
            <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
              <dt className="flex items-center gap-1 text-neutral-400"><IconGauge className="h-3 w-3" /> Confidence</dt>
              <dd className="mt-1 text-[15px] font-semibold tabular-nums text-teal-600">{pct(confidence)}</dd>
            </div>
            <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
              <dt className="flex items-center gap-1 text-neutral-400"><IconClock className="h-3 w-3" /> Started</dt>
              <dd className="mt-1 text-[13px] font-semibold text-neutral-900" title={new Date(disruption.started_at).toLocaleString()}>
                {timeAgo(disruption.started_at)}
              </dd>
            </div>
            <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
              <dt className="flex items-center gap-1 text-neutral-400"><IconMapPin className="h-3 w-3" /> Location</dt>
              <dd className="mt-1 text-[13px] font-semibold text-neutral-900">
                {coords ? `${coords.lat.toFixed(3)}, ${coords.lon.toFixed(3)}` : "—"}
              </dd>
            </div>
            <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
              <dt className="text-neutral-400">Segments affected</dt>
              <dd className="mt-1 text-[15px] font-semibold tabular-nums text-neutral-900">{segmentCount}</dd>
            </div>
          </dl>

          <section className="mt-4">
            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
              Why this score
            </h4>
            <div className="mt-2">
              {detailLoading && !detail ? (
                <div className="h-20 animate-pulse rounded-lg bg-neutral-100" />
              ) : (
                <ConfidenceBreakdown breakdown={detail?.confidence_breakdown} />
              )}
            </div>
          </section>

          <section className="mt-4">
            <h4 className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
              Evidence ledger
              {detail?.evidence?.length ? <span className="tabular-nums">{detail.evidence.length}</span> : null}
            </h4>
            <div className="mt-2">
              {detailLoading && !detail ? (
                <div className="h-16 animate-pulse rounded-lg bg-neutral-100" />
              ) : (
                <EvidenceLedger evidence={detail?.evidence} />
              )}
            </div>
          </section>

          {/* Only rendered when there's something to say — an empty
              "0 trips affected" box is noise, and impact is null whenever
              the disruption has no affected_segment_ids yet. */}
          {affectedTrips.length > 0 && (
            <section className="mt-4">
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
                Live trips through this
              </h4>
              <ul className="mt-2 flex flex-col gap-1">
                {affectedTrips.map((t) => (
                  <li key={t.trip_id} className="flex items-center justify-between rounded-lg bg-red-50/60 px-2.5 py-2 text-[11.5px]">
                    <span className="flex items-center gap-1.5 font-medium text-neutral-800">
                      <IconTruck className="h-3 w-3 text-red-500" /> Trip #{t.trip_id}
                    </span>
                    <span className="capitalize text-neutral-500">{titleize(t.status)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-4">
            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
              Add your assessment
            </h4>
            <p className="mt-1 text-[11px] text-neutral-400">
              Weighted by your role and track record, then re-scored immediately.
            </p>
            <div className="mt-2 flex gap-2">
              <button
                disabled={busy || disruption.status === "resolved"}
                onClick={() => addEvidence(true)}
                className="flex-1 rounded-full bg-emerald-50 px-3 py-2 text-[11.5px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                title={disruption.status === "resolved" ? "Resolved disruptions can't take new evidence" : undefined}
              >
                Confirm on site
              </button>
              <button
                disabled={busy || disruption.status === "resolved"}
                onClick={() => addEvidence(false)}
                className="flex-1 rounded-full bg-amber-50 px-3 py-2 text-[11.5px] font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50"
              >
                Dispute
              </button>
            </div>
          </section>

          {error && <p className="mt-3 text-[11.5px] text-red-600">{error}</p>}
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
          <button
            disabled={busy}
            onClick={handleDelete}
            className="rounded-full bg-red-600 px-3 py-2 text-[12px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            {busy ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}
