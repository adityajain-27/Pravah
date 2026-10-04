"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { StatusBadge } from "@/components/ui/status-badge";
import { useFormat, useT } from "@/lib/i18n";
import type { RoadSegment } from "@/lib/types/api";

export function SegmentCard({ segment, onClose, className }: { segment: RoadSegment; onClose: () => void; className?: string }) {
  const t = useT("livemap");
  const tc = useT("common");
  const f = useFormat();
  const risk = segment.predicted_risk_24h;
  return (
    <section role="dialog" aria-modal="false" aria-label={t("segment.title")} className={className}>
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 break-words font-display text-base font-semibold">{segment.name ?? t("segment.unnamed")}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("segment.close")}
          className="-m-1 inline-flex size-8 shrink-0 items-center justify-center rounded-control text-ink-2 outline-none hover:bg-sunken hover:text-ink focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:size-11"
        >
          <HugeiconsIcon icon={Cancel01Icon} size={16} aria-hidden="true" />
        </button>
      </div>
      <dl className="mt-2 flex flex-col gap-1.5 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-ink-2">{t("segment.status")}</dt>
          <dd>
            {segment.status ? (
              <StatusBadge status={segment.status} label={tc(`segmentStatus.${segment.status}`)} />
            ) : (
              <span className="text-ink-3">{t("segment.statusUnknown")}</span>
            )}
          </dd>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <dt className="text-ink-2">{t("segment.risk")}</dt>
          <dd className="font-medium tabular-nums">
            {risk == null ? <span className="font-normal text-ink-3">{t("segment.riskNone")}</span> : f.number(risk, { style: "percent", maximumFractionDigits: 0 })}
          </dd>
        </div>
      </dl>
    </section>
  );
}
