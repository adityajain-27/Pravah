"use client";

import { useMemo } from "react";
import { StatusBadge } from "@/components/ui/status-badge";
import { SEGMENT_STATUS_META } from "@/components/ui/status-meta";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { RoadSegment } from "@/lib/types/api";

const CAP = 50;

/**
 * Keyboard/screen-reader alternative to clicking a road on the canvas: the
 * segments already loaded for the viewport, worst status first, capped at 50.
 */
export function SegmentListPanel({
  segments,
  onSelect,
  className,
}: {
  segments: RoadSegment[];
  onSelect: (segment: RoadSegment) => void;
  className?: string;
}) {
  const t = useT("map");
  const rows = useMemo(() => {
    const withStatus = segments.filter((s): s is RoadSegment & { status: NonNullable<RoadSegment["status"]> } => !!s.status);
    withStatus.sort(
      (a, b) =>
        SEGMENT_STATUS_META[b.status].order - SEGMENT_STATUS_META[a.status].order ||
        (a.name ?? "").localeCompare(b.name ?? ""),
    );
    return { total: withStatus.length, shown: withStatus.slice(0, CAP) };
  }, [segments]);

  return (
    <details className={cn("rounded-control border border-line bg-surface text-sm shadow-float", className)}>
      <summary className="min-h-9 cursor-pointer list-none px-3 py-2 font-medium text-ink outline-none focus-visible:ring-2 focus-visible:ring-focus">
        {t("segmentList.title")}
      </summary>
      <div className="max-h-64 overflow-auto border-t border-line p-2">
        {rows.shown.length === 0 ? (
          <p className="px-1 text-ink-2">{t("segmentList.empty")}</p>
        ) : (
          <>
            <p className="px-1 pb-1 text-xs text-ink-2">
              {t("segmentList.shown", { count: rows.shown.length, total: rows.total })}. {t("segmentList.hint")}
            </p>
            <Table density="compact">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("segmentList.road")}</TableHead>
                  <TableHead>{t("segmentList.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.shown.map((s) => (
                  <TableRow key={s.segment_id}>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => onSelect(s)}
                        className="rounded-control text-start underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      >
                        {s.name ?? t("segmentList.unnamed", { id: s.segment_id })}
                      </button>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={s.status} size="sm" label={t(`status.${s.status}`)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </div>
    </details>
  );
}
