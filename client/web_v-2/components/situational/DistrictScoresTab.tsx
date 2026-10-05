"use client";

import { useMemo, useState } from "react";
import { fetchAccessibility, fetchConnectivity } from "@/lib/api/situational";
import type { AccessibilityBand, DistrictAccessibility, DistrictScore } from "@/lib/api/situational";
import type { SegmentStatus } from "@/lib/types/api";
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

type Kind = "connectivity" | "accessibility";
type Row = DistrictScore & Partial<Pick<DistrictAccessibility, "accessibility_index" | "band" | "supply_gap_count">>;
type SortKey = "name" | "state" | "connectivity" | "internal" | "index" | "gaps";

const BANDS: AccessibilityBand[] = ["isolated", "poor", "degraded", "good"];
// Reuse the road-status palette so colour/shape meaning stays consistent app-wide.
const BAND_STATUS: Record<AccessibilityBand, SegmentStatus> = {
  good: "open",
  degraded: "soft_avoid",
  poor: "heavy_avoid",
  isolated: "impassable",
};

// null (never computed) sorts last in both directions so unknown never reads as "worst" or "best".
const cmp = (a: number | null, b: number | null, dir: 1 | -1) =>
  a === null && b === null ? 0 : a === null ? 1 : b === null ? -1 : (a - b) * dir;

export function DistrictScoresTab({ kind }: { kind: Kind }) {
  const t = useT("situational");
  const tc = useT("common");
  const f = useFormat();
  const load = useMemo(
    () => (kind === "connectivity" ? () => fetchConnectivity() as Promise<Row[]> : () => fetchAccessibility() as Promise<Row[]>),
    [kind],
  );
  const { data, error, loading, reload } = useLoad(load, [kind]);
  const [state, setState] = useState("all");
  const [band, setBand] = useState("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({
    key: kind === "accessibility" ? "index" : "connectivity",
    dir: "asc", // worst first
  });

  const rows: Row[] = useMemo(() => data ?? [], [data]);
  const states = useMemo(
    () => [...new Set(rows.map((r) => r.state_name).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b)),
    [rows],
  );

  const cutOffCount = rows.filter((r) => r.is_cut_off === true).length;
  const staleCount = rows.filter((r) => r.stale).length;
  const unknownCount = rows.filter((r) => r.connectivity === null).length;
  const bandCounts = useMemo(() => {
    const c: Record<AccessibilityBand, number> = { good: 0, degraded: 0, poor: 0, isolated: 0 };
    for (const r of rows) if (r.band) c[r.band] += 1;
    return c;
  }, [rows]);

  const visible = useMemo(() => {
    const list = rows.filter((r) => (state === "all" || r.state_name === state) && (band === "all" || r.band === band));
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sort.key) {
        case "name": return a.name.localeCompare(b.name) * dir;
        case "state": return (a.state_name ?? "").localeCompare(b.state_name ?? "") * dir;
        case "connectivity": return cmp(a.connectivity, b.connectivity, dir);
        case "internal": return cmp(a.internal_connectivity, b.internal_connectivity, dir);
        case "index": return cmp(a.accessibility_index ?? null, b.accessibility_index ?? null, dir);
        case "gaps": return ((a.supply_gap_count ?? 0) - (b.supply_gap_count ?? 0)) * dir;
      }
    });
  }, [rows, state, band, sort]);

  const onSort = (k: SortKey) => setSort((p) => toggleSort(p, k, "asc"));
  const filtered = state !== "all" || band !== "all";
  const clear = () => { setState("all"); setBand("all"); };
  const pct = (v: number | null | undefined) =>
    v === null || v === undefined ? "-" : f.number(v, { style: "percent", maximumFractionDigits: 0 });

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

      {staleCount > 0 ? (
        <p role="status" className="rounded-control border border-line-strong bg-sunken px-3 py-2 text-sm text-ink">
          {t("scores.staleWarning", { n: staleCount })}
        </p>
      ) : null}

      <section aria-label={t("scores.summaryLabel")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {kind === "accessibility" ? (
          BANDS.map((b) => (
            <div key={b} className="flex flex-col gap-1 rounded-panel border border-line bg-surface p-3">
              <StatusBadge status={BAND_STATUS[b]} label={t(`scores.band.${b}`)} className="self-start" />
              <p className="font-display text-2xl font-semibold tabular-nums text-ink">{f.number(bandCounts[b])}</p>
            </div>
          ))
        ) : (
          <>
            <div className="flex flex-col gap-1 rounded-panel border-2 border-ink bg-surface p-3">
              <StatusBadge status="impassable" label={t("scores.cutOff")} className="self-start" />
              <p className="font-display text-2xl font-semibold tabular-nums text-ink">{f.number(cutOffCount)}</p>
            </div>
            <div className="flex flex-col gap-1 rounded-panel border border-line bg-surface p-3">
              <p className="text-xs font-medium text-ink-2">{t("scores.districts")}</p>
              <p className="font-display text-2xl font-semibold tabular-nums text-ink">{f.number(rows.length)}</p>
            </div>
            <div className="flex flex-col gap-1 rounded-panel border border-line bg-surface p-3">
              <p className="text-xs font-medium text-ink-2">{t("scores.notComputed")}</p>
              <p className="font-display text-2xl font-semibold tabular-nums text-ink">{f.number(unknownCount)}</p>
            </div>
          </>
        )}
      </section>

      <div className="flex flex-wrap items-end gap-3">
        <Field label={t("scores.state")} className="min-w-40">
          <Select value={state} onValueChange={setState}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("scores.allStates")}</SelectItem>
              {states.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        {kind === "accessibility" ? (
          <Field label={t("scores.bandLabel")} className="min-w-40">
            <Select value={band} onValueChange={setBand}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("scores.allBands")}</SelectItem>
                {BANDS.map((b) => <SelectItem key={b} value={b}>{t(`scores.band.${b}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
        ) : null}
        {filtered ? <Button variant="ghost" onClick={clear}>{tc("actions.clear")}</Button> : null}
        <p role="status" className="ms-auto max-w-prose text-sm text-ink-2">
          {t("shown", { n: visible.length, total: rows.length })}
        </p>
      </div>
      <p className="text-sm text-ink-2">{t(kind === "connectivity" ? "scores.hintConnectivity" : "scores.hintAccessibility")}</p>

      {visible.length === 0 ? (
        <EmptyState
          title={rows.length === 0 ? t("scores.emptyTitle") : t("scores.noMatchTitle")}
          body={rows.length === 0 ? t("scores.emptyBody") : t("scores.noMatchBody")}
          action={filtered ? <Button variant="secondary" onClick={clear}>{tc("actions.clear")}</Button> : undefined}
        />
      ) : (
        <div className="rounded-panel border border-line bg-surface" aria-busy={loading}>
          <Table density="compact" aria-label={t(`tabs.${kind}`)}>
            <TableHeader sticky>
              <TableRow>
                <SortHead col="name" label={t("scores.col.district")} sort={sort} onSort={onSort} />
                <SortHead col="state" label={t("scores.col.state")} sort={sort} onSort={onSort} />
                <SortHead col="connectivity" label={t("scores.col.connectivity")} sort={sort} onSort={onSort} numeric />
                <SortHead col="internal" label={t("scores.col.internal")} sort={sort} onSort={onSort} numeric />
                {kind === "accessibility" ? (
                  <>
                    <SortHead col="index" label={t("scores.col.index")} sort={sort} onSort={onSort} numeric />
                    <TableHead>{t("scores.col.band")}</TableHead>
                    <SortHead col="gaps" label={t("scores.col.gaps")} sort={sort} onSort={onSort} numeric />
                  </>
                ) : (
                  <TableHead>{t("scores.col.status")}</TableHead>
                )}
                <TableHead>{t("scores.col.updated")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((r) => (
                <TableRow key={r.district_id}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell>{r.state_name ?? "-"}</TableCell>
                  <TableCell numeric>{pct(r.connectivity)}</TableCell>
                  <TableCell numeric>{pct(r.internal_connectivity)}</TableCell>
                  {kind === "accessibility" ? (
                    <>
                      <TableCell numeric>{pct(r.accessibility_index)}</TableCell>
                      <TableCell>
                        {r.band
                          ? <StatusBadge status={BAND_STATUS[r.band]} size="sm" label={t(`scores.band.${r.band}`)} />
                          : <span className="text-ink-2">{t("scores.unknown")}</span>}
                      </TableCell>
                      <TableCell numeric>{f.number(r.supply_gap_count ?? 0)}</TableCell>
                    </>
                  ) : (
                    <TableCell>
                      {r.is_cut_off === null
                        ? <span className="text-ink-2">{t("scores.unknown")}</span>
                        : r.is_cut_off
                          ? <StatusBadge status="impassable" size="sm" label={t("scores.cutOff")} />
                          : <StatusBadge status="open" size="sm" label={t("scores.reachable")} />}
                    </TableCell>
                  )}
                  <TableCell className={r.stale ? "text-ink font-medium" : "text-ink-2"}>
                    {r.computed_at ? f.relative(r.computed_at) : t("scores.never")}
                    {r.stale && r.computed_at ? ` · ${t("scores.stale")}` : ""}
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
