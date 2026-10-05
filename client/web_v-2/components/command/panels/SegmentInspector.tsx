"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { SEGMENT_STATUSES } from "@/components/ui/status-meta";
import { ConfidenceThread } from "@/components/ui/confidence-thread";
import { RiskScale, heatClass } from "@/components/ui/risk-scale";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { useAnnounce } from "@/components/ui/live-region";
import { fetchRoadSegment, updateSegmentState } from "@/lib/api/network";
import { ApiError } from "@/lib/api/http";
import { useFormat, useLocale, useT } from "@/lib/i18n";
import { INTL_TAG } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";
import type { RoadSegment, RoadSegmentDetail, SegmentStatus } from "@/lib/types/api";
import { errorKind, normalizeConfidence, useCanManage } from "./shared";

export interface SegmentInspectorProps {
  segment: RoadSegment | null;
  onClose: () => void;
  /** Fired after a successful manual state update. */
  onUpdated?: (segmentId: string) => void;
}

type Overlay = { status?: SegmentStatus; confidence?: number };

function SegmentBody({ segment, onUpdated }: { segment: RoadSegment; onUpdated?: (id: string) => void }) {
  const t = useT("command");
  const tc = useT("common");
  const fmt = useFormat();
  const { locale } = useLocale();
  const announce = useAnnounce();
  const canManage = useCanManage();

  const [detail, setDetail] = useState<RoadSegmentDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [nonce, setNonce] = useState(0);
  const [overlay, setOverlay] = useState<Overlay>({});
  const [formStatus, setFormStatus] = useState<SegmentStatus | "">(segment.status ?? "");
  const [formConfidence, setFormConfidence] = useState(() => {
    const c = normalizeConfidence(segment.confidence);
    return c == null ? "" : String(Math.round(c * 100));
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchRoadSegment(segment.segment_id).then(
      (d) => {
        if (cancelled) return;
        setDetail(d);
        setError(null);
      },
      (e: unknown) => {
        if (!cancelled) setError(e);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [segment.segment_id, nonce]);

  const status = overlay.status ?? detail?.status ?? segment.status;
  const confidence = overlay.confidence ?? normalizeConfidence(detail?.confidence ?? segment.confidence);
  const risk = normalizeConfidence(detail?.predicted_risk_24h ?? segment.predicted_risk_24h);
  const pctFmt = (n: number) => fmt.number(n, { style: "percent", maximumFractionDigits: 0 });

  function parseForm(): Overlay | null {
    const next: Overlay = {};
    if (formStatus && formStatus !== (status ?? "")) next.status = formStatus;
    if (formConfidence.trim() !== "") {
      const n = Number(formConfidence);
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        setFormError(t("segment.form.confidenceInvalid"));
        return null;
      }
      const c = n / 100;
      if (Math.abs(c - (confidence ?? -1)) > 0.0005) next.confidence = c;
    }
    if (next.status === undefined && next.confidence === undefined) {
      setFormError(t("segment.form.nothingChanged"));
      return null;
    }
    setFormError(null);
    return next;
  }

  const [pending, setPending] = useState<Overlay | null>(null);
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const p = parseForm();
    if (p) {
      setPending(p);
      setConfirmOpen(true);
    }
  }

  async function apply() {
    if (!pending) return;
    const previous = overlay;
    const body = pending;
    setConfirmOpen(false);
    setBusy(true);
    setOverlay({ ...overlay, ...body });
    try {
      await updateSegmentState(segment.segment_id, body);
      toast({ title: t("segment.form.saved"), tone: "success", toneLabel: t("toast.success") });
      announce(t("segment.form.saved"));
      onUpdated?.(segment.segment_id);
      setNonce((n) => n + 1);
    } catch (err) {
      setOverlay(previous);
      const msg = err instanceof ApiError && err.status === 403 ? t("segment.form.forbidden") : t("segment.form.failed");
      toast({ title: msg, tone: "danger", toneLabel: t("toast.error") });
    } finally {
      setBusy(false);
    }
  }

  const title = segment.name ?? t("segments.unnamed", { id: segment.segment_id });
  const facts: [string, string][] = [];
  if (detail) {
    if (detail.highway) facts.push([t("segment.facts.highway"), detail.highway]);
    if (detail.surface) facts.push([t("segment.facts.surface"), detail.surface]);
    if (detail.length_m != null) facts.push([t("segment.facts.length"), `${fmt.number(detail.length_m / 1000, { maximumFractionDigits: 2 })} km`]);
    if (detail.bridge_load_rating_t != null) facts.push([t("segment.facts.bridgeRating"), `${fmt.number(Number(detail.bridge_load_rating_t))} t`]);
    if (detail.state_updated_at) facts.push([t("segment.facts.updated"), fmt.date(detail.state_updated_at, { dateStyle: "medium", timeStyle: "short" })]);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <p className="break-words font-display text-lg font-semibold text-ink">{title}</p>
        {status ? (
          <StatusBadge status={status} label={tc(`segmentStatus.${status}`)} className="self-start" />
        ) : (
          <Badge className="self-start">{t("segment.noState")}</Badge>
        )}
      </div>

      <section aria-labelledby="si-conf" className="flex flex-col gap-2">
        <h3 id="si-conf" className="font-display text-sm font-semibold text-ink">{t("segment.confidence")}</h3>
        {confidence != null ? (
          <ConfidenceThread value={confidence} label={t("segment.confidence")} locale={INTL_TAG[locale]} />
        ) : (
          <p className="text-sm text-ink-2">{t("segment.confidenceNone")}</p>
        )}
      </section>

      <section aria-labelledby="si-risk" className="flex flex-col gap-2">
        <h3 id="si-risk" className="font-display text-sm font-semibold text-ink">{t("segment.risk.title")}</h3>
        {risk != null ? (
          <>
            <div
              role="meter"
              aria-label={t("segment.risk.title")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(risk * 100)}
              aria-valuetext={pctFmt(risk)}
              className="flex items-center gap-2"
            >
              <span className="h-3 min-w-0 flex-1 overflow-hidden rounded-chip border border-line bg-sunken">
                <span className={cn("block h-full", heatClass(risk))} style={{ width: `${Math.max(2, risk * 100)}%` }} />
              </span>
              <span className="shrink-0 text-sm font-semibold tabular-nums text-ink">{pctFmt(risk)}</span>
            </div>
            <RiskScale lowLabel={t("segment.risk.low")} highLabel={t("segment.risk.high")} label={t("segment.risk.scale")} />
          </>
        ) : (
          <p className="text-sm text-ink-2">{t("segment.risk.none")}</p>
        )}
        <p className="rounded-control border border-line bg-sunken px-2.5 py-1.5 text-xs text-ink-2">{t("segment.risk.softNote")}</p>
      </section>

      <section aria-labelledby="si-hist" className="flex flex-col gap-2">
        <h3 id="si-hist" className="font-display text-sm font-semibold text-ink">{t("segment.history.title")}</h3>
        {error && !detail ? (
          <ErrorState
            kind={errorKind(error)}
            title={tc(`states.error.${errorKind(error)}.title`)}
            body={tc(`states.error.${errorKind(error)}.body`)}
            onRetry={() => setNonce((n) => n + 1)}
            retryLabel={tc("actions.retry")}
            className="py-3"
          />
        ) : !detail ? (
          <Skeleton className="h-16 w-full" aria-busy="true" />
        ) : detail.latest_risk.length === 0 ? (
          <p className="text-sm text-ink-2">{t("segment.history.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
            {detail.latest_risk.map((r) => (
              <li key={`${r.risk_type}-${r.horizon_h}-${r.ts}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-2.5 py-1.5 text-sm">
                <span className="min-w-0 break-words text-ink">
                  {t(`segment.history.type.${r.risk_type}`)} · {r.horizon_h}
                </span>
                <span className="tabular-nums font-medium text-ink">{pctFmt(normalizeConfidence(r.probability) ?? 0)}</span>
                <time dateTime={r.ts} className="w-full text-xs text-ink-3">{fmt.date(r.ts, { dateStyle: "medium", timeStyle: "short" })}</time>
              </li>
            ))}
          </ul>
        )}
      </section>

      {facts.length ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-3">{k}</dt>
              <dd className="min-w-0 break-words text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {canManage ? (
        <section aria-labelledby="si-update" className="flex flex-col gap-3 border-t border-line pt-4">
          <h3 id="si-update" className="font-display text-sm font-semibold text-ink">{t("segment.form.title")}</h3>
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
            <Field label={t("segment.form.status")}>
              <Select value={formStatus} onValueChange={(v) => setFormStatus(v as SegmentStatus)}>
                <SelectTrigger>
                  <SelectValue placeholder={t("segment.form.statusPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {SEGMENT_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {tc(`segmentStatus.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label={t("segment.form.confidence")} hint={t("segment.form.confidenceHint")} error={formError}>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                value={formConfidence}
                onChange={(e) => setFormConfidence(e.target.value)}
              />
            </Field>
            <p className="text-xs text-ink-3">{t("segment.form.noteUnsupported")}</p>
            <Button type="submit" loading={busy} className="self-start">
              {t("segment.form.submit")}
            </Button>
          </form>
        </section>
      ) : null}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent closeLabel={tc("actions.close")}>
          <DialogHeader>
            <DialogTitle>{t("segment.form.confirmTitle")}</DialogTitle>
            <DialogDescription>
              {pending?.status
                ? t("segment.form.confirmStatus", { name: title, status: tc(`segmentStatus.${pending.status}`) })
                : t("segment.form.confirmBody", { name: title })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              {tc("actions.cancel")}
            </Button>
            <Button onClick={apply}>{tc("actions.confirm")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function SegmentInspector({ segment, onClose, onUpdated }: SegmentInspectorProps) {
  const t = useT("command");
  const tc = useT("common");
  return (
    <Sheet modal={false} open={segment != null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent closeLabel={tc("actions.close")}>
        <SheetHeader>
          <SheetTitle>{t("segment.title")}</SheetTitle>
          <SheetDescription>{t("segment.description")}</SheetDescription>
        </SheetHeader>
        {segment ? <SegmentBody key={segment.segment_id} segment={segment} onUpdated={onUpdated} /> : null}
      </SheetContent>
    </Sheet>
  );
}
