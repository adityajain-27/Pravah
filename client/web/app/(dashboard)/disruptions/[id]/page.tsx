"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ConfidenceBreakdown } from "@/components/command/ConfidenceBreakdown";
import { EvidenceLedger } from "@/components/command/EvidenceLedger";
import { Chip, Empty, PageShell, Surface } from "@/components/ui/ix";
import { SEVERITY_COLOR } from "@/components/command/map/icons";
import { toast } from "@/components/ui/toast";
import { addDisruptionEvidence } from "@/lib/api/incidents";
import { fetchRoadSegment } from "@/lib/api/network";
import { ApiError } from "@/lib/api/http";
import { SEGMENT_STATUS_COLOR, SEGMENT_STATUS_LABEL, num, pct, timeAgo, titleize } from "@/lib/format";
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
    <Surface pad>
      <h2 className="flex items-center justify-between text-[14px] font-semibold text-[color:var(--ix-ink)]">
        {title}
        {aside != null && <span className="text-[12px] font-semibold tabular-nums text-[color:var(--ix-ink-3)]">{aside}</span>}
      </h2>
      <div className="mt-3">{children}</div>
    </Surface>
  );
}

function Fact({ label, children, accent }: { label: string; children: React.ReactNode; accent?: boolean }) {
  return (
    <div className="rounded-xl bg-[color:var(--ix-inset)] px-3.5 py-3">
      <dt className="text-[11.5px] text-[color:var(--ix-ink-3)]">{label}</dt>
      <dd className={`mt-1 text-[14px] font-semibold tabular-nums ${accent ? "text-[color:var(--ix-accent)] !text-[18px]" : "text-[color:var(--ix-ink)]"}`}>{children}</dd>
    </div>
  );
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

  const sevColor = detail ? SEVERITY_COLOR[detail.severity] : undefined;

  return (
    <PageShell
      width="base"
      eyebrow={detail ? `Disruption #${detail.disruption_id}${detail.zone_name ? ` · ${detail.zone_name}` : ""}` : "Disruption"}
      live={detail?.status === "active"}
      title={detail ? detail.title || titleize(detail.type) : `Disruption #${params.id}`}
      subtitle={
        detail && (
          <span className="flex flex-wrap items-center gap-2">
            <Chip color={sevColor}>{detail.severity}</Chip>
            <Chip tone="slate" dot={false}>{detail.status}</Chip>
            <Chip tone="slate" dot={false}>{titleize(detail.type)}</Chip>
          </span>
        )
      }
      actions={<Link href="/disruptions" className="ix-btn ix-btn-quiet ix-btn-sm">All disruptions</Link>}
    >
      {loading ? (
        <Surface pad><div className="flex flex-col gap-3" aria-busy="true"><div className="ix-skel h-7 w-2/3" /><div className="ix-skel h-24 w-full" /><div className="ix-skel h-40 w-full" /></div></Surface>
      ) : !valid ? (
        <Surface><Empty title="Disruption not found" hint="That isn't a valid disruption id." action={<Link href="/disruptions" className="ix-btn ix-btn-quiet ix-btn-sm">All disruptions</Link>} /></Surface>
      ) : !detail ? (
        <Surface><Empty title="Could not load this disruption" hint="It may have been deleted, or the server could not be reached." action={<button onClick={() => refreshDetail(id!)} className="ix-btn ix-btn-quiet ix-btn-sm">Try again</button>} /></Surface>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="flex min-w-0 flex-col gap-5">
            <Section title="Overview">
              {detail.description && <p className="mb-3 text-[13px] leading-relaxed text-[color:var(--ix-ink-2)]">{detail.description}</p>}
              <dl className="grid grid-cols-2 gap-2.5">
                <Fact label="Confidence" accent>{pct(num(detail.confidence))}</Fact>
                <Fact label="Started"><span title={fmtDate(detail.started_at)}>{timeAgo(detail.started_at)}</span></Fact>
                <Fact label="Expected clear">{fmtDate(detail.expected_clear_at)}</Fact>
                <Fact label="Location">{coords ? `${coords.lat.toFixed(3)}, ${coords.lon.toFixed(3)}` : "—"}</Fact>
              </dl>
            </Section>

            <Section title="Why this score">
              <ConfidenceBreakdown breakdown={detail.confidence_breakdown} />
            </Section>

            <Section title="Evidence ledger" aside={detail.evidence?.length ? detail.evidence.length : null}>
              <EvidenceLedger evidence={detail.evidence} />
            </Section>
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            {canManage && (
              <Section title="Actions">
                <p className="ix-hint">Your assessment is weighted by your role and track record, then the score is recomputed.</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button disabled={busy || detail.status === "resolved"} onClick={() => addEvidence(true)} className="ix-btn ix-btn-quiet ix-btn-sm">Confirm on site</button>
                  <button disabled={busy || detail.status === "resolved"} onClick={() => addEvidence(false)} className="ix-btn ix-btn-quiet ix-btn-sm">Dispute</button>
                  <button disabled={busy || detail.status === "monitoring" || detail.status === "resolved"} onClick={() => setStatus("monitoring")} className="ix-btn ix-btn-quiet ix-btn-sm">Mark monitoring</button>
                  <button disabled={busy || detail.status === "resolved"} onClick={() => setStatus("resolved")} className="ix-btn ix-btn-primary ix-btn-sm">Mark resolved</button>
                </div>
                {actionError && <p className="mt-3 text-[12px] text-red-600">{actionError}</p>}
              </Section>
            )}

            <Section title="Live trips through this" aside={affectedTrips.length}>
              {affectedTrips.length === 0 ? (
                <p className="ix-hint">No live trips cross this disruption&apos;s segments.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {affectedTrips.map((t) => (
                    <li key={t.trip_id}>
                      <Link href={`/trips/${t.trip_id}`} className="flex items-center justify-between rounded-xl bg-red-50/70 px-3 py-2.5 text-[12.5px] hover:bg-red-50">
                        <span className="font-semibold text-[color:var(--ix-ink)]">Trip TR-{t.trip_id}</span>
                        <span className="text-[color:var(--ix-ink-3)]">{titleize(t.status)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Affected segments" aside={detail.affected_segment_ids.length}>
              {detail.affected_segment_ids.length === 0 ? (
                <p className="ix-hint">No segments linked yet.</p>
              ) : (
                <>
                  <ul className="flex flex-col gap-1.5">
                    {segments.map((sg) => (
                      <li key={sg.segment_id} className="flex items-center justify-between gap-2 rounded-xl bg-[color:var(--ix-inset)] px-3 py-2 text-[12.5px]">
                        <span className="min-w-0 truncate text-[color:var(--ix-ink)]">{sg.name ?? `Segment ${sg.segment_id}`}</span>
                        {sg.status && <Chip color={SEGMENT_STATUS_COLOR[sg.status]}>{SEGMENT_STATUS_LABEL[sg.status]}</Chip>}
                      </li>
                    ))}
                  </ul>
                  {detail.affected_segment_ids.length > SEGMENT_LIST_CAP && (
                    <p className="ix-hint mt-2">Showing {SEGMENT_LIST_CAP} of {detail.affected_segment_ids.length}.</p>
                  )}
                </>
              )}
            </Section>
          </div>
        </div>
      )}
    </PageShell>
  );
}