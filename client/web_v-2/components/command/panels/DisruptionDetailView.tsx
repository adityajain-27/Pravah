"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  File01Icon, CloudAngledRainIcon, ShippingTruck01Icon, AiBrain01Icon, NewsIcon,
  CheckmarkCircle02Icon, Cancel01Icon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { SeverityBadge, Badge, type AlertSeverity } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { ConfidenceThread, type ConfidenceFactor } from "@/components/ui/confidence-thread";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { fetchDisruptionDetail, fetchDisruptionImpact, addDisruptionEvidence } from "@/lib/api/incidents";
import { patchDisruptionStatus } from "@/lib/api/disruptions";
import { fetchRoadSegment } from "@/lib/api/network";
import { ApiError } from "@/lib/api/http";
import { num } from "@/lib/format";
import { useFormat, useLocale, useT } from "@/lib/i18n";
import { INTL_TAG } from "@/lib/i18n/config";
import type {
  ConfidenceBreakdown, DisruptionDetail, DisruptionEvidence, DisruptionImpact, DisruptionStatus,
  EvidenceSourceType, RoadSegmentDetail, Severity,
} from "@/lib/types/api";
import { errorKind, normalizeConfidence, useCanManage } from "./shared";

const SOURCE_ICONS = {
  field_report: File01Icon,
  weather: CloudAngledRainIcon,
  fleet_telemetry: ShippingTruck01Icon,
  ml_prediction: AiBrain01Icon,
  news: NewsIcon,
} as const;
const SOURCE_TYPES = Object.keys(SOURCE_ICONS) as EvidenceSourceType[];
const SEGMENT_LIST_CAP = 12;

const SEVERITY_TO_BADGE: Partial<Record<Severity, AlertSeverity>> = {
  low: "info", medium: "warning", high: "critical", critical: "emergency",
};

type Loaded = {
  detail: DisruptionDetail | null;
  impact: DisruptionImpact | null;
  impactError: unknown;
  segments: RoadSegmentDetail[];
  segmentsFailed: number;
};

const validId = (id: string) => Number.isInteger(Number(id)) && Number(id) > 0;

function useDisruption(id: string) {
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<unknown>(null);
  const [data, setData] = useState<Loaded>({ detail: null, impact: null, impactError: null, segments: [], segmentsFailed: 0 });
  const [nonce, setNonce] = useState(0);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const numeric = Number(id);
    if (!validId(id)) return;
    (async () => {
      const [detailR, impactR] = await Promise.allSettled([fetchDisruptionDetail(numeric), fetchDisruptionImpact(numeric)]);
      if (cancelled) return;
      if (detailR.status === "rejected") {
        // keep last good data visible on refresh failures
        setError(detailR.reason);
        setPhase((p) => (p === "ready" ? "ready" : "error"));
        return;
      }
      const detail = detailR.value;
      const ids = detail.affected_segment_ids.slice(0, SEGMENT_LIST_CAP);
      const segR = await Promise.allSettled(ids.map((s) => fetchRoadSegment(s)));
      if (cancelled) return;
      setData({
        detail,
        impact: impactR.status === "fulfilled" ? impactR.value : null,
        impactError: impactR.status === "rejected" ? impactR.reason : null,
        segments: segR.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
        segmentsFailed: segR.filter((r) => r.status === "rejected").length,
      });
      setError(null);
      setPhase("ready");
      setVersion((v) => v + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [id, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return {
    phase: validId(id) ? phase : ("error" as const),
    error: validId(id) ? error : new ApiError(404, "NOT_FOUND", "Invalid id"),
    version, ...data, setDetail: (d: DisruptionDetail) => setData((s) => ({ ...s, detail: d })), reload };
}

function Section({ title, children, id }: { title: string; children: React.ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="font-display text-sm font-semibold text-ink">
        {title}
      </h3>
      {children}
    </section>
  );
}

function ConfidenceExplainer({ detail }: { detail: DisruptionDetail }) {
  const t = useT("command");
  const locale = useIntlTag();
  const value = normalizeConfidence(detail.confidence);
  const b: ConfidenceBreakdown | null = detail.confidence_breakdown ?? null;
  if (value == null) {
    return <p className="text-sm text-ink-2">{t("confidence.none")}</p>;
  }
  const ratio = (key: "authority" | "reliability" | "recency"): ConfidenceFactor[] => {
    const v = normalizeConfidence(b?.[key] ?? null);
    if (v == null) return [];
    return [{ key, label: t(`confidence.factors.${key}.label`), weight: 1, contribution: v, note: t(`confidence.factors.${key}.meaning`) }];
  };
  const factors = [...ratio("authority"), ...ratio("reliability"), ...ratio("recency")];
  const counts: { key: "corroboration" | "independent_reports" | "contradicting"; value: string }[] = [];
  if (b) {
    if (typeof b.corroboration === "number") counts.push({ key: "corroboration", value: `×${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(b.corroboration)}` });
    if (typeof b.independent_reports === "number") counts.push({ key: "independent_reports", value: new Intl.NumberFormat(locale).format(b.independent_reports) });
    if (typeof b.contradicting === "number") counts.push({ key: "contradicting", value: new Intl.NumberFormat(locale).format(b.contradicting) });
  }
  return (
    <div className="flex flex-col gap-3">
      <ConfidenceThread
        value={value}
        locale={locale}
        label={t("confidence.label")}
        factors={factors}
        factorsLabel={factors.length ? t("confidence.factorsHeading") : undefined}
      />
      {counts.length ? (
        <dl className="flex flex-col gap-2">
          {counts.map((c) => (
            <div key={c.key} className="flex flex-col gap-0.5 rounded-control border border-line bg-sunken px-2.5 py-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <dt className="min-w-0 break-words font-medium text-ink">{t(`confidence.factors.${c.key}.label`)}</dt>
                <dd className="shrink-0 font-semibold tabular-nums text-ink">{c.value}</dd>
              </div>
              <dd className="break-words text-2xs text-ink-3">{t(`confidence.factors.${c.key}.meaning`)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {!b ? <p className="text-xs text-ink-3">{t("confidence.noBreakdown")}</p> : null}
    </div>
  );
}

function useIntlTag(): string {
  const { locale } = useLocale();
  return INTL_TAG[locale];
}

function EvidenceLedger({ evidence }: { evidence: DisruptionEvidence[] }) {
  const t = useT("command");
  const fmt = useFormat();
  if (!evidence.length) return <p className="text-sm text-ink-2">{t("evidence.empty")}</p>;
  return (
    <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
      {evidence.map((e) => {
        const w = num(e.weight);
        return (
          <li key={e.evidence_id} className="flex flex-col gap-1 px-2.5 py-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <HugeiconsIcon icon={SOURCE_ICONS[e.source_type]} size={16} aria-hidden="true" className="shrink-0 text-ink-2" />
              <span className="min-w-0 break-words text-sm font-medium text-ink">{t(`evidence.source.${e.source_type}`)}</span>
              <span
                className={`ms-auto inline-flex items-center gap-1 text-xs font-medium ${e.supports ? "text-sev-open-fg" : "text-danger"}`}
              >
                <HugeiconsIcon icon={e.supports ? CheckmarkCircle02Icon : Cancel01Icon} size={14} aria-hidden="true" />
                {e.supports ? t("evidence.supports") : t("evidence.contradicts")}
              </span>
            </div>
            <div className="flex flex-wrap gap-x-3 text-xs text-ink-3">
              <time dateTime={e.captured_at}>{t("evidence.captured", { time: fmt.date(e.captured_at, { dateStyle: "medium", timeStyle: "short" }) })}</time>
              {w != null ? <span className="tabular-nums">{t("evidence.weight", { value: fmt.number(w, { maximumFractionDigits: 2 }) })}</span> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function AddEvidenceForm({
  disruptionId, onAdded, onSaved, resolved,
}: { disruptionId: number; onAdded: (e: DisruptionEvidence) => () => void; onSaved: () => void; resolved: boolean }) {
  const t = useT("command");
  const [source, setSource] = useState<EvidenceSourceType>("field_report");
  const [supports, setSupports] = useState<"yes" | "no">("yes");
  const [capturedAt, setCapturedAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (resolved) return <p className="text-sm text-ink-2">{t("evidence.resolvedNote")}</p>;

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    setBusy(true);
    const iso = capturedAt ? new Date(capturedAt).toISOString() : undefined;
    const optimistic: DisruptionEvidence = {
      evidence_id: -Date.now(),
      source_type: source,
      reporter_id: null,
      supports: supports === "yes",
      weight: null,
      captured_at: iso ?? new Date().toISOString(),
      ingested_at: new Date().toISOString(),
    };
    const rollback = onAdded(optimistic);
    try {
      await addDisruptionEvidence(disruptionId, { source_type: source, supports: supports === "yes", captured_at: iso });
      toast({ title: t("evidence.added"), description: t("evidence.addedBody"), tone: "success", toneLabel: t("toast.success") });
      setCapturedAt("");
      onSaved();
    } catch (e) {
      rollback();
      const msg = e instanceof ApiError && e.status === 409 ? t("evidence.conflict") : t("evidence.failed");
      setError(msg);
      toast({ title: msg, tone: "danger", toneLabel: t("toast.error") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <Field label={t("evidence.form.source")}>
        <Select value={source} onValueChange={(v) => setSource(v as EvidenceSourceType)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SOURCE_TYPES.map((s) => (
              <SelectItem key={s} value={s}>
                {t(`evidence.source.${s}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label={t("evidence.form.stance")}>
        <Select value={supports} onValueChange={(v) => setSupports(v as "yes" | "no")}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="yes">{t("evidence.supports")}</SelectItem>
            <SelectItem value="no">{t("evidence.contradicts")}</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field label={t("evidence.form.capturedAt")} hint={t("evidence.form.capturedAtHint")} error={error}>
        <Input type="datetime-local" value={capturedAt} max={toLocalInput(new Date())} onChange={(e) => setCapturedAt(e.target.value)} />
      </Field>
      <Button type="submit" loading={busy} className="self-start">
        {t("evidence.form.submit")}
      </Button>
    </form>
  );
}

function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export interface DisruptionDetailViewProps {
  id: string;
  /** Called after a status change or new evidence so hosts can refresh maps/lists. */
  onChanged?: () => void;
  /** Heading level wrapper; the host owns the title element id/semantics. */
  titleId?: string;
  className?: string;
}

/** Shared by DisruptionDrawer and /disruptions/[id]. Fetches by itself. */
export function DisruptionDetailView(props: DisruptionDetailViewProps) {
  return <DetailInner key={props.id} {...props} />;
}

function DetailInner({ id, onChanged, titleId }: DisruptionDetailViewProps) {
  const t = useT("command");
  const tc = useT("common");
  const fmt = useFormat();
  const canManage = useCanManage();
  const { phase, error, version, detail, impact, impactError, segments, segmentsFailed, setDetail, reload } = useDisruption(id);
  // Optimistic rows are tagged with the data version they were added at; a newer load supersedes them.
  const [extras, setExtras] = useState<{ v: number; e: DisruptionEvidence }[]>([]);
  const [statusBusy, setStatusBusy] = useState(false);
  const [confirm, setConfirm] = useState<"monitoring" | "resolved" | null>(null);

  if (phase === "loading") {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-7 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-24 w-full" />
        <SkeletonText lines={4} />
      </div>
    );
  }
  if (phase === "error" || !detail) {
    const notFound = error instanceof ApiError && error.status === 404;
    const kind = errorKind(error);
    return notFound ? (
      <EmptyState title={t("detail.notFound.title")} body={t("detail.notFound.body")} />
    ) : (
      <ErrorState
        kind={kind}
        title={tc(`states.error.${kind}.title`)}
        body={tc(`states.error.${kind}.body`)}
        onRetry={reload}
        retryLabel={tc("actions.retry")}
      />
    );
  }

  const d = detail;
  const resolved = d.status === "resolved";
  const typeLabel = t(`types.${d.type}`);
  const title = d.title?.trim() || typeLabel;
  const badge = SEVERITY_TO_BADGE[d.severity];
  const evidence = [...extras.filter((x) => x.v === version).map((x) => x.e), ...(d.evidence ?? [])].sort((a, b) => Date.parse(b.captured_at) - Date.parse(a.captured_at));
  const numericId = Number(id);

  async function applyStatus(next: "monitoring" | "resolved") {
    const previous = d;
    setStatusBusy(true);
    setDetail({ ...d, status: next, resolved_at: next === "resolved" ? new Date().toISOString() : d.resolved_at });
    setConfirm(null);
    try {
      await patchDisruptionStatus(numericId, next);
      const msg = t(next === "resolved" ? "status.resolvedDone" : "status.monitoringDone");
      toast({ title: msg, tone: "success", toneLabel: t("toast.success") });
      onChanged?.();
      reload();
    } catch (e) {
      setDetail(previous);
      const msg = e instanceof ApiError && e.status === 403 ? t("status.forbidden") : t("status.failed");
      toast({ title: msg, tone: "danger", toneLabel: t("toast.error") });
    } finally {
      setStatusBusy(false);
    }
  }

  function addOptimistic(e: DisruptionEvidence) {
    setExtras((x) => [{ v: version, e }, ...x]);
    return () => setExtras((x) => x.filter((y) => y.e.evidence_id !== e.evidence_id));
  }
  function evidenceDone() {
    // the server re-ran the confidence engine: pull the fresh number and ledger, then drop the local copy
    onChanged?.();
    reload();
  }

  const segmentTotal = d.affected_segment_ids.length;
  const statusLabel = (s: DisruptionStatus) => t(`status.${s}`);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <h2 id={titleId} className="break-words font-display text-xl font-semibold text-ink">
          {title}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {badge ? (
            <SeverityBadge severity={badge} label={t(`severityLevel.${d.severity}`)} />
          ) : (
            <Badge>{t(`severityLevel.${d.severity}`)}</Badge>
          )}
          <Badge>{statusLabel(d.status)}</Badge>
          <span className="min-w-0 break-words text-xs text-ink-2">{d.zone_name ? t("events.zone", { zone: d.zone_name }) : t("events.noZone")}</span>
        </div>
        <p className="text-xs text-ink-3">
          {t("detail.started", { time: fmt.date(d.started_at, { dateStyle: "medium", timeStyle: "short" }) })}
          {d.expected_clear_at ? ` · ${t("detail.expectedClear", { time: fmt.date(d.expected_clear_at, { dateStyle: "medium", timeStyle: "short" }) })}` : ""}
        </p>
        {d.description ? <p className="break-words text-sm text-ink-2">{d.description}</p> : null}
      </header>

      <Section id="dd-confidence" title={t("confidence.title")}>
        <ConfidenceExplainer detail={d} />
      </Section>

      {canManage ? (
        <Section id="dd-actions" title={t("status.title")}>
          <div className="flex flex-wrap gap-2">
            {d.status === "active" ? (
              <Button variant="secondary" loading={statusBusy} onClick={() => setConfirm("monitoring")}>
                {t("status.markMonitoring")}
              </Button>
            ) : null}
            {!resolved ? (
              <Button variant="secondary" loading={statusBusy} onClick={() => setConfirm("resolved")}>
                {t("status.markResolved")}
              </Button>
            ) : (
              <p className="text-sm text-ink-2">{t("status.alreadyResolved")}</p>
            )}
          </div>
        </Section>
      ) : null}

      <Section id="dd-evidence" title={t("evidence.title")}>
        <EvidenceLedger evidence={evidence} />
      </Section>

      {canManage ? (
        <Section id="dd-add-evidence" title={t("evidence.form.title")}>
          <AddEvidenceForm
            disruptionId={numericId}
            resolved={resolved}
            onAdded={addOptimistic}
            onSaved={evidenceDone}
          />
        </Section>
      ) : null}

      <Section id="dd-impact" title={t("impact.title")}>
        {impactError ? (
          <ErrorState
            kind={errorKind(impactError)}
            title={t("impact.failed")}
            onRetry={reload}
            retryLabel={tc("actions.retry")}
            className="py-3"
          />
        ) : impact ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-ink">{t("impact.trips", { n: fmt.number(impact.affected_trips.length) })}</p>
            {impact.affected_trips.length ? (
              <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
                {impact.affected_trips.map((trip) => (
                  <li key={trip.trip_id} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-sm">
                    <span className="min-w-0 break-words">{t("impact.trip", { id: trip.trip_id })}</span>
                    <Badge>{t(`impact.tripStatus.${trip.status}`)}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-2">{t("impact.noTrips")}</p>
            )}
            <p className="text-xs text-ink-3">{t("impact.reroutesNote")}</p>
          </div>
        ) : null}
      </Section>

      <Section id="dd-segments" title={t("segments.title", { n: fmt.number(segmentTotal) })}>
        {segmentTotal === 0 ? (
          <p className="text-sm text-ink-2">{t("segments.none")}</p>
        ) : (
          <>
            <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
              {segments.map((s) => (
                <li key={s.segment_id} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
                  <span className="min-w-0 break-words text-sm text-ink">{s.name ?? t("segments.unnamed", { id: s.segment_id })}</span>
                  {s.status ? <StatusBadge size="sm" status={s.status} label={tc(`segmentStatus.${s.status}`)} /> : <Badge>{t("segments.noState")}</Badge>}
                </li>
              ))}
            </ul>
            {segmentTotal > SEGMENT_LIST_CAP || segmentsFailed ? (
              <p className="text-xs text-ink-3">
                {segmentsFailed ? t("segments.someFailed", { n: segmentsFailed }) + " " : ""}
                {segmentTotal > SEGMENT_LIST_CAP ? t("segments.capped", { shown: SEGMENT_LIST_CAP, total: segmentTotal }) : ""}
              </p>
            ) : null}
          </>
        )}
      </Section>

      <Dialog open={confirm != null} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent closeLabel={tc("actions.close")}>
          <DialogHeader>
            <DialogTitle>{confirm === "resolved" ? t("status.confirmResolvedTitle") : t("status.confirmMonitoringTitle")}</DialogTitle>
            <DialogDescription>{confirm === "resolved" ? t("status.confirmResolvedBody") : t("status.confirmMonitoringBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              {tc("actions.cancel")}
            </Button>
            <Button onClick={() => confirm && applyStatus(confirm)}>{tc("actions.confirm")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
