"use client";

import { useEffect, useState } from "react";
import { useDashboardStore } from "@/store/dashboardStore";
import { ReportReviewDialog } from "@/components/command/ReportReviewDialog";
import { ReporterTrust } from "@/components/command/ReporterTrust";
import type { DisruptionOrReportType, FieldReportStatus } from "@/lib/types/api";
import { timeAgo, titleize } from "@/lib/format";
import {
  IconTriangleAlert, IconClock, IconGauge, IconCheck, IconMapPin, IconCamera,
} from "@/components/marketing/icons";
import { IconX } from "@/components/command/icons";
import { Chip, Empty, PageShell, Segmented, Stat, StatStrip, Surface, SurfaceHead } from "@/components/ui/ix";
import { SEVERITY_COLOR, REPORT_COLOR } from "@/components/command/map/icons";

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

  const tabs = STATUS_TABS.map((t) => ({ id: String(t.value), label: t.label }));
  const confirmedShown = fieldReports.filter((f) => f.status === "confirmed").length;
  const needsAttention = fieldReports.filter((f) => f.status === "pending" && (f.severity === "critical" || f.severity === "high")).length;

  return (
    <PageShell
      eyebrow="Field intelligence"
      title="Verification queue"
      subtitle="Confirming or rejecting a report moves the reporter's reliability prior — the weight the confidence engine gives everything they file next."
      width="base"
    >
      <StatStrip cols={3}>
        <Stat label="Awaiting review" value={pendingCount} sub="oldest first matters most" tone="amber" />
        <Stat label="High or critical pending" value={needsAttention} sub="in the loaded list" tone="red" />
        <Stat label="Matches this filter" value={total} sub={total > fieldReports.length ? `showing ${fieldReports.length}` : `${confirmedShown} confirmed in view`} tone="teal" />
      </StatStrip>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented
          label="Report status"
          value={String(filter.status)}
          onChange={(v) => setReportFilter({ status: (v === "null" ? null : v) as FieldReportStatus | null })}
          options={tabs}
        />
        <label className="relative">
          <span className="sr-only">Filter by report type</span>
          <select
            value={filter.type ?? ""}
            onChange={(e) => setReportFilter({ type: (e.target.value || null) as DisruptionOrReportType | null })}
            className="ix-select !h-9 !min-h-0 !w-auto !rounded-full !py-0 !pl-3.5 !text-[12.5px] font-semibold"
          >
            <option value="">All types</option>
            {TYPE_OPTIONS.map((t) => <option key={t} value={t}>{titleize(t)}</option>)}
          </select>
        </label>
      </div>

      {error && <div className="ix-alert" role="alert">{error}</div>}

      <Surface>
        <SurfaceHead title="Reports" hint="Click a row to open the evidence, location and reporter history" />
        {fieldReports.length === 0 ? (
          <Empty title="Queue is clear" hint="Nothing matches this filter right now." icon={<IconCheck className="h-5 w-5" />} />
        ) : (
          <ul className="ix-list">
            {fieldReports.map((f) => {
              const c = SEVERITY_COLOR[f.severity];
              return (
                <li
                  key={f.report_id}
                  onClick={() => setReviewing({ id: f.report_id, rejecting: false })}
                  className="ix-row cursor-pointer flex-col items-stretch sm:flex-row sm:items-center"
                  style={{ ["--rail" as string]: c }}
                >
                  <span className="ix-icon-tile" style={{ ["--c" as string]: c }}><IconTriangleAlert /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="ix-row-title capitalize">{titleize(f.type)}</h3>
                      <Chip color={c}>{f.severity}</Chip>
                      <ReporterTrust reporterId={f.reporter_id} />
                    </div>
                    <div className="ix-row-meta">
                      <span className="flex items-center gap-1" title={new Date(f.captured_at).toLocaleString()}><IconClock className="h-3 w-3" /> {timeAgo(f.captured_at)}</span>
                      {f.gps_accuracy_m != null && <span className="flex items-center gap-1"><IconGauge className="h-3 w-3" /> ±{Math.round(f.gps_accuracy_m)} m GPS</span>}
                      {/* A mis-snap blocks an innocent road, so this is called out past 50 m. */}
                      {f.snap_distance_m != null && (
                        <span className={`flex items-center gap-1 ${f.snap_distance_m > 50 ? "font-semibold text-amber-600" : ""}`}>
                          <IconMapPin className="h-3 w-3" /> {Math.round(f.snap_distance_m)} m from road
                        </span>
                      )}
                      {f.snapped_segment_id == null && <span className="font-semibold text-amber-600">Not snapped to a road</span>}
                      {f.photo_keys.length > 0 && <span className="flex items-center gap-1"><IconCamera className="h-3 w-3" /> {f.photo_keys.length} photo{f.photo_keys.length === 1 ? "" : "s"}</span>}
                      {f.lat != null && f.lon != null && <span className="ix-mono">{f.lat.toFixed(4)}, {f.lon.toFixed(4)}</span>}
                    </div>
                  </div>

                  {/* Decisions only for pending: updating a decided report is rejected server-side and has already moved the reporter's prior once. */}
                  {f.status === "pending" ? (
                    <div className="flex shrink-0 gap-2" onClick={(e) => e.stopPropagation()}>
                      <button disabled={busyId === f.report_id} onClick={() => decide(f.report_id, "confirmed")} className="ix-btn ix-btn-primary ix-btn-sm">
                        <IconCheck /> Confirm
                      </button>
                      <button disabled={busyId === f.report_id} onClick={() => setReviewing({ id: f.report_id, rejecting: true })} className="ix-btn ix-btn-danger ix-btn-sm">
                        <IconX className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  ) : (
                    <Chip color={REPORT_COLOR[f.status]}>{f.status}</Chip>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Surface>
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
    </PageShell>
  );
}