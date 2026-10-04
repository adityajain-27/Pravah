"use client";

import { useMemo, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { fetchSupplyGaps } from "@/lib/api/network";
import type { SupplyGap, SupplyGapSeverity } from "@/lib/types/api";
import { SeverityBadge, type AlertSeverity } from "@/components/ui/badge";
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

const SEVERITIES: SupplyGapSeverity[] = ["critical", "shortage", "watch"];
const RANK: Record<SupplyGapSeverity, number> = { critical: 3, shortage: 2, watch: 1 };
const BADGE: Record<SupplyGapSeverity, AlertSeverity> = { critical: "critical", shortage: "warning", watch: "info" };

type SortKey = "zone" | "commodity" | "demand" | "stock" | "severity";

const num = (v: string | number | null): number | null => {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function SupplyGapsTab() {
  const t = useT("situational");
  const tc = useT("common");
  const f = useFormat();
  const { data, error, loading, reload } = useLoad(fetchSupplyGaps, []);
  const [zone, setZone] = useState("all");
  const [sev, setSev] = useState("all");
  const [cut, setCut] = useState("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "severity", dir: "desc" });

  const rows: SupplyGap[] = useMemo(() => data ?? [], [data]);

  const zones = useMemo(() => {
    const m = new Map<number, string>();
    for (const r of rows) if (r.zone) m.set(r.zone.zone_id, r.zone.name);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [rows]);

  const counts = useMemo(() => {
    const c: Record<SupplyGapSeverity, number> = { critical: 0, shortage: 0, watch: 0 };
    for (const r of rows) c[r.severity] += 1;
    return c;
  }, [rows]);
  const cutOff = useMemo(() => rows.filter((r) => r.is_cut_off), [rows]);

  const visible = useMemo(() => {
    const list = rows.filter(
      (r) =>
        (zone === "all" || String(r.zone_id) === zone) &&
        (sev === "all" || r.severity === sev) &&
        (cut === "all" || (cut === "yes") === r.is_cut_off),
    );
    const dir = sort.dir === "asc" ? 1 : -1;
    const key = (r: SupplyGap): number | string => {
      switch (sort.key) {
        case "zone": return r.zone?.name ?? "";
        case "commodity": return r.commodity_type;
        case "demand": return num(r.demand_qty) ?? -Infinity;
        case "stock": return num(r.stock_days_remaining) ?? Infinity;
        case "severity": return RANK[r.severity];
      }
    };
    return [...list].sort((a, b) => {
      const x = key(a), y = key(b);
      return (typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number)) * dir;
    });
  }, [rows, zone, sev, cut, sort]);

  const onSort = (k: SortKey) => setSort((p) => toggleSort(p, k, k === "severity" || k === "demand" ? "desc" : "asc"));
  const filtered = zone !== "all" || sev !== "all" || cut !== "all";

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

  const stockText = (v: string | number | null) => {
    const n = num(v);
    return n === null ? t("supply.unknown") : t("supply.days", { n: f.number(n, { maximumFractionDigits: 1 }) });
  };

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <p role="status" className="rounded-control border border-line bg-sunken px-3 py-2 text-sm text-ink-2">
          {t("staleNotice")}{" "}
          <Button variant="link" onClick={reload}>{tc("actions.retry")}</Button>
        </p>
      ) : null}

      <section aria-label={t("supply.summaryLabel")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {SEVERITIES.map((s) => (
          <div key={s} className="flex flex-col gap-1 rounded-panel border border-line bg-surface p-3">
            <SeverityBadge severity={BADGE[s]} label={t(`supply.severity.${s}`)} className="self-start" />
            <p className="font-display text-2xl font-semibold tabular-nums text-ink">{f.number(counts[s])}</p>
          </div>
        ))}
        <div className="flex flex-col gap-1 rounded-panel border-2 border-ink bg-surface p-3">
          <StatusBadge status="impassable" label={t("supply.cutOff")} className="self-start" />
          <p className="font-display text-2xl font-semibold tabular-nums text-ink">{f.number(cutOff.length)}</p>
        </div>
      </section>

      {cutOff.length > 0 ? (
        <section aria-label={t("supply.cutOffTitle")} className="rounded-panel border-2 border-ink bg-surface p-3">
          <h2 className="flex items-center gap-2 font-display text-base font-semibold text-ink">
            <HugeiconsIcon icon={Alert02Icon} size={18} aria-hidden="true" />
            {t("supply.cutOffTitle")}
          </h2>
          <p className="mt-1 text-sm text-ink-2">{t("supply.cutOffBody")}</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {cutOff.map((r) => (
              <li key={r.gap_id} className="rounded-chip border border-line-strong bg-sunken px-2 py-1 text-sm text-ink">
                {r.zone?.name ?? t("supply.zoneUnknown")} · {t(`commodity.${r.commodity_type}`)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <Field label={t("filters.zone")} className="min-w-40">
          <Select value={zone} onValueChange={setZone}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("filters.allZones")}</SelectItem>
              {zones.map(([id, name]) => <SelectItem key={id} value={String(id)}>{name}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field label={t("filters.severity")} className="min-w-40">
          <Select value={sev} onValueChange={setSev}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("filters.allSeverities")}</SelectItem>
              {SEVERITIES.map((s) => <SelectItem key={s} value={s}>{t(`supply.severity.${s}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field label={t("filters.cutOff")} className="min-w-40">
          <Select value={cut} onValueChange={setCut}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("filters.cutAll")}</SelectItem>
              <SelectItem value="yes">{t("filters.cutYes")}</SelectItem>
              <SelectItem value="no">{t("filters.cutNo")}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        {filtered ? (
          <Button variant="ghost" onClick={() => { setZone("all"); setSev("all"); setCut("all"); }}>
            {tc("actions.clear")}
          </Button>
        ) : null}
        <p role="status" className="ms-auto text-sm text-ink-2">{t("shown", { n: visible.length, total: rows.length })}</p>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title={rows.length === 0 ? t("supply.emptyTitle") : t("supply.noMatchTitle")}
          body={rows.length === 0 ? t("supply.emptyBody") : t("supply.noMatchBody")}
          action={filtered ? <Button variant="secondary" onClick={() => { setZone("all"); setSev("all"); setCut("all"); }}>{tc("actions.clear")}</Button> : undefined}
        />
      ) : (
        <div className="rounded-panel border border-line bg-surface">
          <Table density="compact" aria-label={t("tabs.supply")}>
            <TableHeader sticky>
              <TableRow>
                <SortHead col="zone" label={t("supply.col.zone")} sort={sort} onSort={onSort} />
                <SortHead col="commodity" label={t("supply.col.commodity")} sort={sort} onSort={onSort} />
                <TableHead>{t("supply.col.priority")}</TableHead>
                <SortHead col="demand" label={t("supply.col.demand")} sort={sort} onSort={onSort} numeric />
                <SortHead col="stock" label={t("supply.col.stock")} sort={sort} onSort={onSort} numeric />
                <SortHead col="severity" label={t("supply.col.severity")} sort={sort} onSort={onSort} />
                <TableHead>{t("supply.col.cutOff")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((r) => (
                <TableRow key={r.gap_id}>
                  <TableCell>{r.zone?.name ?? t("supply.zoneUnknown")}</TableCell>
                  <TableCell>{t(`commodity.${r.commodity_type}`)}</TableCell>
                  <TableCell>{r.priority ? t(`priority.${r.priority}`) : "-"}</TableCell>
                  <TableCell numeric>{num(r.demand_qty) === null ? "-" : f.number(num(r.demand_qty) as number)}</TableCell>
                  <TableCell numeric>{stockText(r.stock_days_remaining)}</TableCell>
                  <TableCell><SeverityBadge severity={BADGE[r.severity]} label={t(`supply.severity.${r.severity}`)} /></TableCell>
                  <TableCell>
                    {r.is_cut_off
                      ? <StatusBadge status="impassable" size="sm" label={t("supply.cutOff")} />
                      : <span className="text-ink-2">{t("supply.notCutOff")}</span>}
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
