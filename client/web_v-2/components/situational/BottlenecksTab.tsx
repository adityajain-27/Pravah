"use client";

import { useMemo, useState } from "react";
import { fetchBottlenecks } from "@/lib/api/network";
import type { Bottleneck, SegmentStatus } from "@/lib/types/api";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableHead, TableRow } from "@/components/ui/table";
import { useFormat, useT } from "@/lib/i18n";
import { errorKind } from "./errorKind";
import { SortHead, toggleSort, type SortDir } from "./SortHead";
import { useLoad } from "./useLoad";

const RANK_TO_STATUS: Record<number, SegmentStatus> = { 1: "open", 2: "soft_avoid", 3: "heavy_avoid", 4: "impassable" };
const WORST_FIRST: SegmentStatus[] = ["impassable", "heavy_avoid", "soft_avoid", "open"];
const LIMITS = ["20", "50", "100"];

type SortKey = "name" | "segments" | "worst" | "confidence";

export function BottlenecksTab() {
  const t = useT("situational");
  const tc = useT("common");
  const f = useFormat();
  const [limit, setLimit] = useState("20");
  const { data, error, loading, reload } = useLoad(() => fetchBottlenecks(Number(limit)), [limit]);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "worst", dir: "desc" });

  const rows: Bottleneck[] = useMemo(() => data ?? [], [data]);
  const worstOf = (r: Bottleneck): SegmentStatus => RANK_TO_STATUS[r.worst_severity_rank] ?? "open";

  const counts = useMemo(() => {
    const c: Record<SegmentStatus, number> = { open: 0, soft_avoid: 0, heavy_avoid: 0, impassable: 0 };
    for (const r of rows) c[RANK_TO_STATUS[r.worst_severity_rank] ?? "open"] += 1;
    return c;
  }, [rows]);

  const sorted = useMemo(() => {
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      switch (sort.key) {
        case "name": return a.name.localeCompare(b.name) * dir;
        case "segments": return (a.disrupted_segment_count - b.disrupted_segment_count) * dir;
        case "worst": return (a.worst_severity_rank - b.worst_severity_rank || a.disrupted_segment_count - b.disrupted_segment_count) * dir;
        case "confidence": return ((a.avg_confidence ?? -1) - (b.avg_confidence ?? -1)) * dir;
      }
    });
  }, [rows, sort]);

  const onSort = (k: SortKey) => setSort((p) => toggleSort(p, k, k === "name" ? "asc" : "desc"));

  if (loading && data === null && !error) {
    return <div className="flex flex-col gap-3"><Skeleton className="h-20 w-full" /><Skeleton className="h-64 w-full" /></div>;
  }
  if (error && data === null) {
    const k = errorKind(error);
    return (
      <ErrorState kind={k} title={tc(`states.error.${k}.title`)} body={tc(`states.error.${k}.body`)}
        onRetry={reload} retryLabel={tc("actions.retry")} />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <p role="status" className="rounded-control border border-line bg-sunken px-3 py-2 text-sm text-ink-2">
          {t("staleNotice")} <Button variant="link" onClick={reload}>{tc("actions.retry")}</Button>
        </p>
      ) : null}

      <section aria-label={t("bottlenecks.summaryLabel")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {WORST_FIRST.filter((s) => s !== "open").map((s) => (
          <div key={s} className="flex flex-col gap-1 rounded-panel border border-line bg-surface p-3">
            <StatusBadge status={s} label={tc(`segmentStatus.${s}`)} className="self-start" />
            <p className="font-display text-2xl font-semibold tabular-nums text-ink">{f.number(counts[s])}</p>
            <p className="text-xs text-ink-2">{t("bottlenecks.corridorsWorst")}</p>
          </div>
        ))}
        <div className="flex flex-col gap-1 rounded-panel border border-line bg-surface p-3">
          <p className="text-xs font-medium text-ink-2">{t("bottlenecks.totalLabel")}</p>
          <p className="font-display text-2xl font-semibold tabular-nums text-ink">{f.number(rows.length)}</p>
        </div>
      </section>

      <div className="flex flex-wrap items-end gap-3">
        <Field label={t("bottlenecks.limit")} className="min-w-40">
          <Select value={limit} onValueChange={setLimit}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {LIMITS.map((l) => <SelectItem key={l} value={l}>{t("bottlenecks.limitOption", { n: l })}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <p className="ms-auto max-w-prose text-sm text-ink-2">{t("bottlenecks.hint")}</p>
      </div>

      {sorted.length === 0 ? (
        <EmptyState title={t("bottlenecks.emptyTitle")} body={t("bottlenecks.emptyBody")} />
      ) : (
        <div className="rounded-panel border border-line bg-surface" aria-busy={loading}>
          <Table density="compact" aria-label={t("tabs.bottlenecks")}>
            <TableHeader sticky>
              <TableRow>
                <SortHead col="name" label={t("bottlenecks.col.road")} sort={sort} onSort={onSort} />
                <TableHead>{t("bottlenecks.col.zone")}</TableHead>
                <SortHead col="segments" label={t("bottlenecks.col.segments")} sort={sort} onSort={onSort} numeric />
                <SortHead col="worst" label={t("bottlenecks.col.worst")} sort={sort} onSort={onSort} />
                <TableHead>{t("bottlenecks.col.common")}</TableHead>
                <SortHead col="confidence" label={t("bottlenecks.col.confidence")} sort={sort} onSort={onSort} numeric />
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((r) => (
                <TableRow key={`${r.name}|${r.zone_id ?? ""}`}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell>{r.zone_id === null ? "-" : t("bottlenecks.zoneId", { id: r.zone_id })}</TableCell>
                  <TableCell numeric>{f.number(r.disrupted_segment_count)}</TableCell>
                  <TableCell><StatusBadge status={worstOf(r)} size="sm" label={tc(`segmentStatus.${worstOf(r)}`)} /></TableCell>
                  <TableCell><StatusBadge status={r.most_common_status} size="sm" label={tc(`segmentStatus.${r.most_common_status}`)} /></TableCell>
                  <TableCell numeric>
                    {r.avg_confidence === null ? "-" : f.number(r.avg_confidence, { style: "percent", maximumFractionDigits: 0 })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
