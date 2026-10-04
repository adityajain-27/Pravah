"use client";

import { useEffect, useMemo, useRef } from "react";
import { Button } from "@/components/ui/button";
import { ConfidenceThread } from "@/components/ui/confidence-thread";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFormat, useLocale, useT } from "@/lib/i18n";
import type { Disruption } from "@/lib/types/api";

export interface DisruptionListViewProps {
  disruptions: Disruption[];
  onSelect: (d: Disruption) => void;
  onClose: () => void;
}

/** Keyboard / screen-reader alternative to the map: active disruptions, most confident first. */
export function DisruptionListView({ disruptions, onSelect, onClose }: DisruptionListViewProps) {
  const t = useT("command");
  const tm = useT("map");
  const fmt = useFormat();
  const { locale } = useLocale();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const rows = useMemo(
    () => [...disruptions].sort((a, b) => (b.confidence ?? -1) - (a.confidence ?? -1)),
    [disruptions],
  );

  return (
    <section
      aria-labelledby="canvas-list-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className="absolute inset-0 z-[1100] flex flex-col gap-3 overflow-y-auto bg-paper p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 id="canvas-list-title" ref={headingRef} tabIndex={-1} className="font-display text-lg font-semibold outline-none">
            {t("canvas.list.title")}
          </h2>
          <p className="text-sm text-ink-2">{t("canvas.list.description")}</p>
        </div>
        <Button variant="secondary" onClick={onClose}>
          {t("canvas.list.close")}
        </Button>
      </div>
      {rows.length === 0 ? (
        <EmptyState title={t("canvas.list.emptyTitle")} body={t("canvas.list.emptyBody")} />
      ) : (
        <Table>
          <caption className="sr-only">{t("canvas.list.title")}</caption>
          <TableHeader>
            <TableRow>
              <TableHead>{t("canvas.list.type")}</TableHead>
              <TableHead>{t("canvas.list.status")}</TableHead>
              <TableHead>{t("canvas.list.severity")}</TableHead>
              <TableHead>{t("canvas.list.confidence")}</TableHead>
              <TableHead>{t("canvas.list.zone")}</TableHead>
              <TableHead>{t("canvas.list.started")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((d) => (
              <TableRow key={d.disruption_id}>
                <TableCell>
                  <Button variant="link" onClick={() => onSelect(d)}>
                    {d.title ?? tm(`disruption.type.${d.type}`)}
                  </Button>
                </TableCell>
                <TableCell>{tm(`disruption.status.${d.status}`)}</TableCell>
                <TableCell>{t(`canvas.list.severityLevel.${d.severity}`)}</TableCell>
                <TableCell className="min-w-40">
                  {d.confidence === null ? (
                    <span className="text-ink-2">{tm("disruption.confidence.unknown")}</span>
                  ) : (
                    <ConfidenceThread value={d.confidence} label={t("canvas.list.confidence")} locale={locale} ticks={10} />
                  )}
                </TableCell>
                <TableCell>{d.zone_name ?? "-"}</TableCell>
                <TableCell>{fmt.date(d.started_at, { dateStyle: "medium", timeStyle: "short" })}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
