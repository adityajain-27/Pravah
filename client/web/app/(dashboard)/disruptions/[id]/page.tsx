"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CommandNav } from "@/components/command/CommandNav";
import { ConfidenceBreakdown } from "@/components/command/ConfidenceBreakdown";
import { EvidenceLedger } from "@/components/command/EvidenceLedger";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { addDisruptionEvidence } from "@/lib/api/incidents";
import { fetchRoadSegment } from "@/lib/api/network";
import { ApiError } from "@/lib/api/http";
import { SEGMENT_STATUS_CHIP, SEGMENT_STATUS_LABEL, SEVERITY_CHIP, num, pct, timeAgo, titleize } from "@/lib/format";
import { pointCoords, type RoadSegmentDetail } from "@/lib/types/api";
import { useAuthStore } from "@/store/authStore";
import { useDashboardStore } from "@/store/dashboardStore";

const MANAGER_ROLES = ["admin", "state_officer", "district_officer", "pwd_engineer"];
const SEGMENT_LIST_CAP = 12;

const fmtDate = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "—";

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="glass-panel-light rounded-2xl p-5">
      <h2 className="flex items-center justify-between text-[13px] font-semibold uppercase tracking-wide text-neutral-400">
        {title}
        {aside}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function DarkState({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl bg-[#07100e]">{children}</div>;
}

export default function DisruptionDetailPage() {
  const params = useParams<{ id: string }>();
  const valid = /^\d+$/.test(params.id ?? "") && Number(params.id) > 0;
  const id = valid ? Number(params.id) : null;

  const role = useAuthStore((s) => s.user?.role);
  const canManage = !!role && MANAGER_ROLES.includes(role);

  const selectedId = useDashboardStore((s) => s.selectedDisruptionId);
  const selectDisruption = useDashboardStore((s) => s.selectDisruption);
  const refreshDetail = useDashboardStore((s) => s.refreshDetail);
  const updateDisruptionStatus = useDashboardStore((s) => s.updateDisruptionStatus);
  const storeDetail = useDashboardStore((s) => s.detail);
  const impact = useDashboardStore((s) => s.impact);
  const detailLoading = useDashboardStore((s) => s.detailLoading);

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [segments, setSegments] = useState<RoadSegmentDetail[]>([]);

  // The store's detail slot is shared with the Command Center drawer, so
  // claim it for this page and release it on the way out — otherwise the
  // drawer would pop open for this disruption when you go back to the map.
  useEffect(() => {
    if (id === null) return;
    selectDisruption(id);
    return () => selectDisruption(null);
  }, [id, selectDisruption]);

  const detail = storeDetail?.disruption_id === id ? storeDetail : null;
  const segmentIds = detail?.affected_segment_ids;

  useEffect(() => {
    if (!segmentIds?.length) return;
    let cancelled = false;
    Promise.allSettled(segmentIds.slice(0, SEGMENT_LIST_CAP).map((s) => fetchRoadSegment(s))).then((rs) => {
      if (!cancelled) setSegments(rs.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])));
    });
    return () => {
      cancelled = true;
    };
  }, [segmentIds]);

  const loading = valid && !detail && (selectedId !== id || detailLoading);

  const run = async (fn: () => Promise<void>, failure: string) => {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
    } catch (e) {
      setActionError(e instanceof ApiError && e.status === 409 ? "This disruption is resolved and can't take new evidence." : e instanceof Error ? e.message : failure);
    } finally {
      setBusy(false);
    }
  };

  const setStatus = (status: "monitoring" | "resolved") =>
    run(async () => {
      await updateDisruptionStatus(id!, status);
      toast({ title: status === "resolved" ? "Marked resolved" : "Marked monitoring", tone: "success" });
    }, "Could not update status.");

  const addEvidence = (supports: boolean) =>
    run(async () => {
      await addDisruptionEvidence(id!, { source_type: "field_report", supports });
      await refreshDetail(id!);
      toast({ title: "Assessment added", tone: "success" });
    }, "Could not add evidence.");

  const coords = detail ? pointCoords(detail.geom_centroid ?? detail.geom) : null;
  const affectedTrips = impact?.affected_trips ?? [];

  return (
    <div className="bg-command flex min-h-dvh flex-col">
      <CommandNav />
      <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[20px] font-semibold text-neutral-900">
              {detail ? detail.title || titleize(detail.type) : `Disruption #${params.id}`}
            </h1>
            {detail && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-neutral-400">
                <span className="font-mono">#{detail.disruption_id}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${SEVERITY_CHIP[detail.severity]}`}>
                  {detail.severity}
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-500 ring-1 ring-inset ring-neutral-200">
                  {detail.status}
                </span>
                <span>{detail.zone_name ?? "No zone"}</span>
              </div>
            )}
          </div>
          <Link
            href="/disruptions"
            className="rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-neutral-500 ring-1 ring-neutral-200 hover:text-neutral-900"
          >
            All disruptions
          </Link>
        </div>

        {loading ? (
          <div className="rounded-2xl bg-[#07100e] p-4" aria-busy="true">
            <div className="flex flex-col gap-3">
              <Skeleton className="h-7 w-2/3" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          </div>
        ) : !valid ? (
          <DarkState>
            <EmptyState title="Disruption not found" body="That isn't a valid disruption id." />
          </DarkState>
        ) : !detail ? (
          <DarkState>
            <ErrorState
              title="Could not load this disruption"
              body="It may have been deleted, or the server could not be reached."
              onRetry={() => refreshDetail(id!)}
            />
          </DarkState>
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="flex min-w-0 flex-col gap-5">
              <Section title="Overview">
                {detail.description && <p className="mb-3 text-[12.5px] leading-relaxed text-neutral-600">{detail.description}</p>}
                <dl className="grid grid-cols-2 gap-2.5 text-[12px]">
                  <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
                    <dt className="text-neutral-400">Confidence</dt>
                    <dd className="mt-1 text-[15px] font-semibold tabular-nums text-teal-600">{pct(num(detail.confidence))}</dd>
                  </div>
                  <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
                    <dt className="text-neutral-400">Started</dt>
                    <dd className="mt-1 text-[13px] font-semibold text-neutral-900" title={fmtDate(detail.started_at)}>{timeAgo(detail.started_at)}</dd>
                  </div>
                  <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
                    <dt className="text-neutral-400">Expected clear</dt>
                    <dd className="mt-1 text-[13px] font-semibold text-neutral-900">{fmtDate(detail.expected_clear_at)}</dd>
                  </div>
                  <div className="rounded-lg bg-neutral-50 px-3 py-2.5">
                    <dt className="text-neutral-400">Location</dt>
                    <dd className="mt-1 text-[13px] font-semibold text-neutral-900">
                      {coords ? `${coords.lat.toFixed(3)}, ${coords.lon.toFixed(3)}` : "—"}
                    </dd>
                  </div>
                </dl>
              </Section>

              <Section title="Why this score">
                <ConfidenceBreakdown breakdown={detail.confidence_breakdown} />
              </Section>

              <Section title="Evidence ledger" aside={detail.evidence?.length ? <span className="tabular-nums">{detail.evidence.length}</span> : null}>
                <EvidenceLedger evidence={detail.evidence} />
              </Section>
            </div>

            <div className="flex min-w-0 flex-col gap-5">
              {canManage && (
                <Section title="Actions">
                  <p className="text-[11px] text-neutral-400">
                    Your assessment is weighted by your role and track record, then the score is recomputed.
                  </p>
                  <div className="mt-2 flex gap-2">
                    <button
                      disabled={busy || detail.status === "resolved"}
                      onClick={() => addEvidence(true)}
                      className="flex-1 rounded-full bg-emerald-50 px-3 py-2 text-[11.5px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      Confirm on site
                    </button>
                    <button
                      disabled={busy || detail.status === "resolved"}
                      onClick={() => addEvidence(false)}
                      className="flex-1 rounded-full bg-amber-50 px-3 py-2 text-[11.5px] font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50"
                    >
                      Dispute
                    </button>
                  </div>
                  <div className="mt-2 flex gap-2">
                    <button
                      disabled={busy || detail.status === "monitoring" || detail.status === "resolved"}
                      onClick={() => setStatus("monitoring")}
                      className="flex-1 rounded-full bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50"
                    >
                      Mark monitoring
                    </button>
                    <button
                      disabled={busy || detail.status === "resolved"}
                      onClick={() => setStatus("resolved")}
                      className="flex-1 rounded-full bg-teal-600 px-3 py-2 text-[12px] font-semibold text-white hover:bg-teal-500 disabled:opacity-50"
                    >
                      Mark resolved
                    </button>
                  </div>
                  {actionError && <p className="mt-3 text-[11.5px] text-red-600">{actionError}</p>}
                </Section>
              )}

              <Section title="Live trips through this" aside={<span className="tabular-nums">{affectedTrips.length}</span>}>
                {affectedTrips.length === 0 ? (
                  <p className="text-[12px] text-neutral-400">No live trips cross this disruption&apos;s segments.</p>
                ) : (
                  <ul className="flex flex-col gap-1">
                    {affectedTrips.map((t) => (
                      <li key={t.trip_id}>
                        <Link
                          href={`/trips/${t.trip_id}`}
                          className="flex items-center justify-between rounded-lg bg-red-50/60 px-2.5 py-2 text-[11.5px] hover:bg-red-50"
                        >
                          <span className="font-medium text-neutral-800">Trip TR-{t.trip_id}</span>
                          <span className="text-neutral-500">{titleize(t.status)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section title="Affected segments" aside={<span className="tabular-nums">{detail.affected_segment_ids.length}</span>}>
                {detail.affected_segment_ids.length === 0 ? (
                  <p className="text-[12px] text-neutral-400">No segments linked yet.</p>
                ) : (
                  <>
                    <ul className="flex flex-col gap-1">
                      {segments.map((s) => (
                        <li key={s.segment_id} className="flex items-center justify-between gap-2 rounded-lg bg-neutral-50 px-2.5 py-1.5 text-[12px]">
                          <span className="min-w-0 truncate text-neutral-800">{s.name ?? `Segment ${s.segment_id}`}</span>
                          {s.status && (
                            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${SEGMENT_STATUS_CHIP[s.status]}`}>
                              {SEGMENT_STATUS_LABEL[s.status]}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                    {detail.affected_segment_ids.length > SEGMENT_LIST_CAP && (
                      <p className="mt-2 text-[11px] text-neutral-400">
                        Showing {SEGMENT_LIST_CAP} of {detail.affected_segment_ids.length}.
                      </p>
                    )}
                  </>
                )}
              </Section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
