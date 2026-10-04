"use client";

import { useCallback, useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfidenceThread, type ConfidenceFactor } from "@/components/ui/confidence-thread";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchDisruptionDetail } from "@/lib/api/incidents";
import { useFormat, useLocale, useT } from "@/lib/i18n";
import type { Disruption, DisruptionDetail } from "@/lib/types/api";
import type { DisruptionsState } from "./useDisruptions";
import { cn } from "@/lib/utils";

function useLabels() {
  const t = useT("livemap");
  const tm = useT("map");
  return {
    t,
    type: (d: Pick<Disruption, "type">) => tm(`disruption.type.${d.type}`),
    status: (d: Pick<Disruption, "status">) => t(`detail.statusValue.${d.status}`),
    severity: (d: Pick<Disruption, "severity">) => t(`severity.${d.severity}`),
  };
}

export function DisruptionList({
  state,
  selectedId,
  onSelect,
}: {
  state: DisruptionsState;
  selectedId: number | null;
  onSelect: (d: Disruption) => void;
}) {
  const L = useLabels();
  const { t } = L;
  const f = useFormat();
  const retryLabel = useRetry();
  const pct = (c: number | null) => (c == null ? t("panel.confidenceUnrated") : t("panel.confidence", { value: f.number(c, { style: "percent", maximumFractionDigits: 0 }) }));

  if (state.status === "loading") {
    return (
      <div role="status" className="flex flex-col gap-2">
        <span className="sr-only">{t("panel.loading")}</span>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    );
  }
  if (state.status === "error") {
    return <ErrorState kind="unavailable" title={t("panel.errorTitle")} body={t("panel.errorBody")} onRetry={state.refetch} retryLabel={retryLabel} />;
  }
  return (
    <div className="flex flex-col gap-2">
      {state.stale && state.updatedAt ? (
        <p role="status" className="rounded-control border border-line bg-sunken px-2 py-1.5 text-xs text-ink-2">
          {t("panel.stale", { time: f.time(state.updatedAt) })}
        </p>
      ) : null}
      {state.items.length === 0 ? (
        <EmptyState title={t("panel.emptyTitle")} body={t("panel.emptyBody")} />
      ) : (
        <ul aria-label={t("panel.listLabel")} className="flex flex-col gap-1.5">
          {state.items.map((d) => (
            <li key={d.disruption_id}>
              <button
                type="button"
                onClick={() => onSelect(d)}
                aria-current={selectedId === d.disruption_id ? "true" : undefined}
                className={cn(
                  "flex w-full flex-col gap-1 rounded-control border border-line bg-surface px-3 py-2 text-start outline-none hover:bg-sunken focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11",
                  selectedId === d.disruption_id && "border-ink",
                )}
              >
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words font-medium text-ink">{L.type(d)}</span>
                  <Badge variant={d.status === "active" ? "danger" : "neutral"}>{L.status(d)}</Badge>
                </span>
                <span className="break-words text-xs text-ink-2">
                  {d.zone_name ?? t("panel.zoneUnknown")} · {pct(d.confidence)}
                </span>
                {d.title ? <span className="line-clamp-2 break-words text-xs text-ink-3">{d.title}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function useRetry() {
  return useT("common")("actions.retry");
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line py-1.5 text-sm last:border-0">
      <dt className="shrink-0 text-ink-2">{label}</dt>
      <dd className="min-w-0 break-words text-end text-ink">{children}</dd>
    </div>
  );
}

export function DisruptionDetailView({ summary, onBack }: { summary: Disruption; onBack: () => void }) {
  const L = useLabels();
  const { t } = L;
  const f = useFormat();
  const { locale } = useLocale();
  const retryLabel = useRetry();
  const [detail, setDetail] = useState<DisruptionDetail | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const id = summary.disruption_id;

  useEffect(() => {
    let alive = true;
    fetchDisruptionDetail(id)
      .then((d) => {
        if (!alive) return;
        setDetail(d);
        setStatus("ready");
      })
      .catch(() => alive && setStatus("error"));
    return () => {
      alive = false;
    };
  }, [id, attempt]);

  const retry = useCallback(() => {
    setStatus("loading");
    setAttempt((n) => n + 1);
  }, []);

  const d = detail ?? summary;
  const conf = d.confidence;
  const b = detail?.confidence_breakdown ?? null;
  const factors: ConfidenceFactor[] = [];
  if (b) {
    if (typeof b.authority === "number") factors.push({ key: "authority", label: t("detail.authority"), weight: 0, contribution: b.authority });
    if (typeof b.reliability === "number") factors.push({ key: "reliability", label: t("detail.reliability"), weight: 0, contribution: b.reliability });
    if (typeof b.recency === "number") factors.push({ key: "recency", label: t("detail.recency"), weight: 0, contribution: b.recency });
  }
  const when = (iso: string | null) => (iso ? f.date(iso, { dateStyle: "medium", timeStyle: "short" }) : t("detail.notRecorded"));

  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" size="sm" className="-ms-2 w-fit" onClick={onBack}>
        <HugeiconsIcon icon={ArrowLeft01Icon} size={16} aria-hidden="true" className="rtl:rotate-180" />
        {t("detail.back")}
      </Button>
      <div className="flex flex-col gap-1">
        <h3 className="text-xl">{L.type(d)}</h3>
        {d.title ? <p className="break-words text-sm text-ink-2">{d.title}</p> : null}
        {d.description ? <p className="break-words text-sm text-ink-3">{d.description}</p> : null}
      </div>
      <dl>
        <Row label={t("detail.zone")}>{d.zone_name ?? t("detail.notRecorded")}</Row>
        <Row label={t("detail.status")}>{L.status(d)}</Row>
        <Row label={t("detail.severity")}>{L.severity(d)}</Row>
        <Row label={t("detail.started")}>{when(d.started_at)}</Row>
        <Row label={t("detail.expectedClear")}>{when(d.expected_clear_at)}</Row>
      </dl>
      <section aria-label={t("detail.confidence")} className="flex flex-col gap-2">
        {conf == null ? (
          <p className="text-sm text-ink-2">{t("detail.confidenceUnrated")}</p>
        ) : (
          <ConfidenceThread
            value={conf}
            label={t("detail.confidence")}
            factors={factors}
            factorsLabel={t("detail.factors")}
            locale={locale}
          />
        )}
        {status === "loading" ? (
          <div role="status">
            <span className="sr-only">{t("detail.loading")}</span>
            <Skeleton className="h-12 w-full" />
          </div>
        ) : null}
        {status === "error" ? (
          <ErrorState kind="unavailable" title={t("detail.errorTitle")} body={t("detail.errorBody")} onRetry={retry} retryLabel={retryLabel} className="py-4" />
        ) : null}
        {status === "ready" && b ? (
          <ul className="flex flex-col gap-0.5 text-xs text-ink-2">
            {typeof b.corroboration === "number" ? <li>{t("detail.corroboration", { value: f.number(b.corroboration, { maximumFractionDigits: 2 }) })}</li> : null}
            {typeof b.independent_reports === "number" ? <li>{t("detail.independent", { count: f.number(b.independent_reports) })}</li> : null}
            {typeof b.contradicting === "number" ? <li>{t("detail.contradicting", { count: f.number(b.contradicting) })}</li> : null}
          </ul>
        ) : null}
        {status === "ready" && !b ? <p className="text-xs text-ink-3">{t("detail.noBreakdown")}</p> : null}
      </section>
    </div>
  );
}
