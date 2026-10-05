"use client";

import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon, Cancel01Icon, MapsLocation01Icon, ImageNotFound01Icon } from "@hugeicons/core-free-icons";
import { fetchUserReliability } from "@/lib/api/ops";
import { ApiError } from "@/lib/api/http";
import { Button } from "@/components/ui/button";
import { ConfidenceThread, type ConfidenceFactor } from "@/components/ui/confidence-thread";
import { Skeleton } from "@/components/ui/skeleton";
import { useFormat, useLocale, useT } from "@/lib/i18n";
import { useLoad } from "@/components/situational/useLoad";
import { useMapFocusStore } from "@/store/mapFocusStore";
import { ReportSeverity, ReportStatusBadge } from "./badges";
import { isNum, type TriageReport } from "./types";
import type { FieldReportStatus } from "@/lib/types/api";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
      <dt className="shrink-0 text-xs font-medium text-ink-2 sm:w-32">{label}</dt>
      <dd className="min-w-0 break-words text-sm text-ink">{children}</dd>
    </div>
  );
}

function Reliability({ reporterId }: { reporterId: string | null }) {
  const t = useT("reports");
  const { locale } = useLocale();
  const { data, error, loading } = useLoad(
    () => (reporterId ? fetchUserReliability(reporterId) : Promise.resolve(null)),
    [reporterId],
  );
  if (!reporterId) return <p className="text-sm text-ink-2">{t("reporter.none")}</p>;
  if (loading && !data) return <Skeleton className="h-10 w-full" />;
  if (error || !data) {
    const denied = error instanceof ApiError && (error.status === 403 || error.status === 404);
    return <p className="text-sm text-ink-2">{denied ? t("reporter.notAllowed") : t("reporter.failed")}</p>;
  }
  const alpha = data.reports_confirmed;
  const beta = data.reports_rejected;
  return (
    <div className="flex flex-col gap-2">
      <ConfidenceThread
        value={data.reliability}
        label={t("reporter.reliability")}
        locale={locale}
      />
      <p className="text-sm text-ink-2">{t("reporter.counts", { confirmed: alpha, rejected: beta })}</p>
      <p className="text-xs text-ink-3">{t("reporter.explain")}</p>
    </div>
  );
}

function Score({ r }: { r: TriageReport }) {
  const t = useT("reports");
  const { locale } = useLocale();
  const headline = [r.ml_score, r.score, r.confidence_score].find(isNum);
  if (headline === undefined) {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-ink">{t("score.none")}</p>
        <p className="text-xs text-ink-3">{t("score.noneBody")}</p>
      </div>
    );
  }
  const factors: ConfidenceFactor[] = [];
  if (isNum(r.quality_score) || isNum(r.report_quality_score)) {
    factors.push({ key: "quality", label: t("score.quality"), weight: 1, contribution: (r.report_quality_score ?? r.quality_score) as number });
  }
  if (isNum(r.credibility_score) && r.credibility_score > 0) {
    factors.push({ key: "cred", label: t("score.credibility"), weight: 1, contribution: r.credibility_score });
  }
  if (isNum(r.agreement_score)) {
    factors.push({ key: "agree", label: t("score.agreement"), weight: 1, contribution: r.agreement_score });
  }
  if (isNum(r.reporter_trust_at_submit)) {
    factors.push({ key: "trust", label: t("score.trust"), weight: 1, contribution: r.reporter_trust_at_submit });
  }
  return (
    <div className="flex flex-col gap-2">
      <ConfidenceThread
        value={headline}
        label={t("score.label")}
        factors={factors.length ? factors : undefined}
        factorsLabel={t("score.factors")}
        locale={locale}
      />
      <p className="text-xs text-ink-3">{t("score.explain")}</p>
    </div>
  );
}

export interface ReportDetailProps {
  report: TriageReport;
  status: FieldReportStatus | null | undefined;
  canAct: boolean;
  busy: boolean;
  onDecide: (id: number, s: "confirmed" | "rejected") => void;
}

export function ReportDetail({ report: r, status, canAct, busy, onDecide }: ReportDetailProps) {
  const t = useT("reports");
  const f = useFormat();
  const focus = useMapFocusStore((s) => s.focus);
  const hasPos = isNum(r.lat) && isNum(r.lon);
  const place =
    [r.highway_ref, [r.landmark_a, r.landmark_b].filter(Boolean).join(" - ")].filter(Boolean).join(", ") || null;
  const typeLabel = t(`type.${r.type}`);
  const decided = status === "confirmed" || status === "rejected";

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <h2 className="break-words font-display text-lg font-semibold text-ink">{typeLabel}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <ReportSeverity severity={r.severity} />
          <ReportStatusBadge status={status} />
        </div>
      </header>

      <dl className="flex flex-col gap-2">
        <Row label={t("detail.captured")}>
          {f.date(r.captured_at, { dateStyle: "medium", timeStyle: "short" })}
          <span className="text-ink-2"> ({f.relative(r.captured_at)})</span>
        </Row>
        <Row label={t("detail.location")}>
          {place ? <span className="block">{place}</span> : null}
          {hasPos ? (
            <span className="block tabular-nums text-ink-2">
              {t("detail.coords", { lat: f.number(r.lat as number, { maximumFractionDigits: 5 }), lon: f.number(r.lon as number, { maximumFractionDigits: 5 }) })}
            </span>
          ) : (
            <span className="text-ink-2">{t("detail.noLocation")}</span>
          )}
          {isNum(r.gps_accuracy_m) ? (
            <span className="block text-xs text-ink-3">{t("detail.accuracy", { m: f.number(r.gps_accuracy_m, { maximumFractionDigits: 0 }) })}</span>
          ) : null}
          <span className="block text-xs text-ink-3">{r.snapped_segment_id ? t("detail.snapped") : t("detail.notSnapped")}</span>
        </Row>
        {r.description ? <Row label={t("detail.note")}>{r.description}</Row> : null}
        {r.ai_caption ? <Row label={t("detail.caption")}>{r.ai_caption}</Row> : null}
        {r.incident_type ? <Row label={t("detail.incident")}>{r.incident_type}</Row> : null}
      </dl>

      {hasPos ? (
        <Button
          asChild
          variant="secondary"
          size="sm"
          className="self-start"
        >
          <Link
            href="/command-center"
            onClick={() => focus({ lat: r.lat as number, lon: r.lon as number, label: place ?? typeLabel })}
          >
            <HugeiconsIcon icon={MapsLocation01Icon} size={16} aria-hidden="true" />
            {t("detail.openMap")}
          </Link>
        </Button>
      ) : null}

      <section aria-labelledby={`rep-score-${r.report_id}`} className="flex flex-col gap-2">
        <h3 id={`rep-score-${r.report_id}`} className="text-sm font-semibold text-ink">{t("score.heading")}</h3>
        <Score r={r} />
      </section>

      <section aria-labelledby={`rep-rel-${r.report_id}`} className="flex flex-col gap-2">
        <h3 id={`rep-rel-${r.report_id}`} className="text-sm font-semibold text-ink">{t("reporter.heading")}</h3>
        <Reliability reporterId={r.reporter_id} />
      </section>

      <section aria-labelledby={`rep-photo-${r.report_id}`} className="flex flex-col gap-2">
        <h3 id={`rep-photo-${r.report_id}`} className="text-sm font-semibold text-ink">{t("photos.heading")}</h3>
        {r.photo_keys?.length ? (
          <p className="flex items-start gap-2 text-sm text-ink-2">
            <HugeiconsIcon icon={ImageNotFound01Icon} size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span>{t("photos.unavailable", { n: r.photo_keys.length })}</span>
          </p>
        ) : (
          <p className="text-sm text-ink-2">{t("photos.none")}</p>
        )}
      </section>

      <section aria-label={t("actions.heading")} className="flex flex-col gap-2 border-t border-line pt-4">
        {canAct ? (
          decided ? (
            <p className="text-sm text-ink-2">{t("actions.decided")}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => onDecide(r.report_id, "confirmed")}>
                <HugeiconsIcon icon={CheckmarkCircle02Icon} size={16} aria-hidden="true" />
                {t("actions.confirm")}
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => onDecide(r.report_id, "rejected")}>
                <HugeiconsIcon icon={Cancel01Icon} size={16} aria-hidden="true" />
                {t("actions.reject")}
              </Button>
            </div>
          )
        ) : (
          <p className="text-sm text-ink-2">{t("actions.noPermission")}</p>
        )}
        <p className="text-xs text-ink-3">{t("actions.scoreGated")}</p>
      </section>
    </div>
  );
}
