"use client";

import { useEffect, useState } from "react";
import { useDashboardStore } from "@/store/dashboardStore";
import { ReportReviewDialog } from "@/components/command/ReportReviewDialog";
import { CommandNav } from "@/components/command/CommandNav";
import { ReporterTrust } from "@/components/command/ReporterTrust";
import type { DisruptionOrReportType, FieldReportStatus, Severity } from "@/lib/types/api";
import { timeAgo, titleize } from "@/lib/format";
import {
  IconTriangleAlert, IconClock, IconGauge, IconCheck, IconMapPin, IconCamera, IconFilter,
} from "@/components/marketing/icons";
import { IconX } from "@/components/command/icons";

const SEVERITY_STYLE: Record<Severity, string> = {
  unknown: "bg-neutral-50 text-neutral-500 ring-neutral-100",
  low: "bg-sky-50 text-sky-600 ring-sky-100",
  medium: "bg-amber-50 text-amber-600 ring-amber-100",
  high: "bg-orange-50 text-orange-600 ring-orange-100",
  critical: "bg-red-50 text-red-600 ring-red-100",
};

const STATUS_TABS: { value: FieldReportStatus | null; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "rejected", label: "Rejected" },
  { value: null, label: "All" },
];

// REPORT_TYPES in field-report.validation.js — the five the submit endpoint
// accepts. DisruptionOrReportType has three more (road_blockage,
// traffic_disruption, other) that only the ML/disruption path produces, so
// filtering field reports by those would never match anything.
const TYPE_OPTIONS: DisruptionOrReportType[] = [
  "landslide", "flood", "road_damage", "bridge_damage", "congestion",
];

// Real two-stage model: field reports (citizen/officer submissions) are
// confirmed or rejected here via PATCH /field-reports/:id/status — this
// is REPORT_VERIFIERS-only (admin/state_officer/district_officer).
//
// Filtering is server-side (?status=&type=). With limit capped at 100 and
// ORDER BY created_at DESC, a client-side filter would mean "pending among
// the 100 newest" and would hide the oldest pending report — the one this
// queue most needs to show.
export default function VerificationQueuePage() {
  const connect = useDashboardStore((s) => s.connect);
  const updateFieldReportStatus = useDashboardStore((s) => s.updateFieldReportStatus);
  const fieldReports = useDashboardStore((s) => s.fieldReports);
  const filter = useDashboardStore((s) => s.reportFilter);
  const setReportFilter = useDashboardStore((s) => s.setReportFilter);
  const total = useDashboardStore((s) => s.fieldReportTotal);
  const pendingCount = useDashboardStore((s) => s.pendingReportCount);

  useEffect(() => {
    const disconnect = connect();
    return disconnect;
  }, [connect]);

  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Which report is open in the review dialog, and whether the card's Reject
  // button opened it (straight into the reason form).
  const [reviewing, setReviewing] = useState<{ id: number; rejecting: boolean } | null>(null);
  const reviewed = reviewing ? fieldReports.find((f) => f.report_id === reviewing.id) ?? null : null;

  const decide = async (id: number, status: "confirmed" | "rejected", note?: string) => {
    setBusyId(id);
    setError(null);
    try {
      await updateFieldReportStatus(id, status, note);
      setReviewing(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update that report.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-command flex min-h-dvh flex-col">
      <CommandNav />
      <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[20px] font-semibold text-neutral-900">Verification queue</h1>
            <p className="mt-0.5 max-w-xl text-[13px] text-neutral-500">
              Confirming or rejecting a report moves the reporter&apos;s reliability prior — that&apos;s the
              weight the confidence engine gives everything they file next.
            </p>
          </div>
          <div className="glass-panel-light flex items-center gap-2 rounded-full px-4 py-2 text-[12px]">
            <span className="font-semibold text-amber-600">{pendingCount}</span>
            <span className="text-neutral-400">awaiting review</span>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            {STATUS_TABS.map((t) => {
              const on = filter.status === t.value;
              return (
                <button
                  key={t.label}
                  onClick={() => setReportFilter({ status: t.value })}
                  className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                    on ? "bg-teal-600 text-white" : "bg-white text-neutral-500 ring-1 ring-neutral-200 hover:text-neutral-900"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 ring-1 ring-neutral-200">
            <IconFilter className="h-3 w-3 text-neutral-400" />
            <select
              value={filter.type ?? ""}
              onChange={(e) => setReportFilter({ type: (e.target.value || null) as DisruptionOrReportType | null })}
              className="bg-transparent py-0.5 pr-1 text-[12px] text-neutral-700 focus:outline-none"
              aria-label="Filter by report type"
            >
              <option value="">All types</option>
              {TYPE_OPTIONS.map((t) => (
                <option key={t} value={t}>{titleize(t)}</option>
              ))}
            </select>
          </div>

          <span className="text-[11.5px] text-neutral-400">
            {total} match{total === 1 ? "" : "es"}
            {total > fieldReports.length && ` · showing ${fieldReports.length}`}
          </span>
        </div>

        {error && (
          <div className="mb-3 rounded-xl bg-red-50 px-4 py-2.5 text-[12px] text-red-700 ring-1 ring-inset ring-red-100">
            {error}
          </div>
        )}

        <div className="flex flex-col gap-3">
          {fieldReports.length === 0 && (
            <div className="glass-panel-light rounded-2xl px-6 py-12 text-center text-[13px] text-neutral-400">
              Nothing here right now.
            </div>
          )}
          {fieldReports.map((f) => (
            <div key={f.report_id} onClick={() => setReviewing({ id: f.report_id, rejecting: false })} className="glass-panel-light flex cursor-pointer flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-500">
                <IconTriangleAlert className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[13.5px] font-semibold text-neutral-900">{titleize(f.type)}</h3>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${SEVERITY_STYLE[f.severity]}`}>
                    {f.severity}
                  </span>
                  <ReporterTrust reporterId={f.reporter_id} />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-400">
                  <span className="flex items-center gap-1" title={new Date(f.captured_at).toLocaleString()}>
                    <IconClock className="h-3 w-3" /> {timeAgo(f.captured_at)}
                  </span>
                  {f.gps_accuracy_m != null && (
                    <span className="flex items-center gap-1"><IconGauge className="h-3 w-3" /> ±{Math.round(f.gps_accuracy_m)}m GPS</span>
                  )}
                  {/* A mis-snap blocks an innocent road, so this is called out
                      loudly past 50m rather than shown as a neutral figure. */}
                  {f.snap_distance_m != null && (
                    <span className={`flex items-center gap-1 ${f.snap_distance_m > 50 ? "font-medium text-amber-600" : ""}`}>
                      <IconMapPin className="h-3 w-3" /> {Math.round(f.snap_distance_m)}m from road
                    </span>
                  )}
                  {f.snapped_segment_id == null && (
                    <span className="font-medium text-amber-600">not snapped to a road</span>
                  )}
                  {f.photo_keys.length > 0 && (
                    <span className="flex items-center gap-1">
                      <IconCamera className="h-3 w-3" /> {f.photo_keys.length} photo{f.photo_keys.length === 1 ? "" : "s"}
                    </span>
                  )}
                  {f.lat != null && f.lon != null && (
                    <span className="tabular-nums">{f.lat.toFixed(4)}, {f.lon.toFixed(4)}</span>
                  )}
                </div>
              </div>

              {/* Decision buttons only for pending — updateStatus on an
                  already-decided report is a write the server rejects, and it
                  has already moved the reporter's prior once. */}
              {f.status === "pending" ? (
                <div className="flex shrink-0 gap-2 sm:w-auto" onClick={(e) => e.stopPropagation()}>
                  <button disabled={busyId === f.report_id} onClick={() => decide(f.report_id, "confirmed")} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-emerald-50 px-3.5 py-2 text-[12px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 sm:flex-none">
                    <IconCheck className="h-3.5 w-3.5" /> Confirm
                  </button>
                  <button disabled={busyId === f.report_id} onClick={() => setReviewing({ id: f.report_id, rejecting: true })} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-red-50 px-3.5 py-2 text-[12px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 sm:flex-none">
                    <IconX className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              ) : (
                <span
                  className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset ${
                    f.status === "confirmed"
                      ? "bg-emerald-50 text-emerald-700 ring-emerald-100"
                      : "bg-neutral-50 text-neutral-500 ring-neutral-200"
                  }`}
                >
                  {f.status}
                </span>
              )}
            </div>
          ))}
        </div>
        {reviewed && reviewing && (
          <ReportReviewDialog
            key={reviewed.report_id}
            report={reviewed}
            startRejecting={reviewing.rejecting}
            busy={busyId === reviewed.report_id}
            error={error}
            onDecide={(status, note) => decide(reviewed.report_id, status, note)}
            onClose={() => setReviewing(null)}
          />
        )}
      </div>
    </div>
  );
}
