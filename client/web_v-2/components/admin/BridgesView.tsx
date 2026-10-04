"use client";

import { useCallback, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon, BridgeIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shell/PageHeader";
import { Pager, StateChip, useResource } from "@/components/logistics/shared";
import { fetchBridgesPage } from "@/lib/api/admin";
import { updateBridgeRating } from "@/lib/api/network";
import { num } from "@/lib/format";
import { useFormat, useT } from "@/lib/i18n";
import { BRIDGE_EDIT_ROLES } from "@/lib/roles";
import type { Bridge } from "@/lib/types/api";
import { useAuthStore } from "@/store/authStore";
import { EditBridgeDialog, type BridgePatch } from "./EditBridgeDialog";
import { AdminError, useNotify } from "./shared";

const PAGE_SIZE = 20;
/** Mirrors RATING_WRITERS in server/src/modules/infrastructure/bridges/bridge.routes.js. */

function posNumber(v: string): number | null | "bad" {
  if (v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : "bad";
}

export function BridgesView() {
  const t = useT("admin");
  const c = useT("common");
  const f = useFormat();
  const notify = useNotify();
  const role = useAuthStore((s) => s.user?.role);
  const canEdit = !!role && BRIDGE_EDIT_ROLES.includes(role);

  const [page, setPage] = useState(1);

  // Draft inputs vs the filters actually sent to the server.
  const [zoneDraft, setZoneDraft] = useState("");
  const [maxDraft, setMaxDraft] = useState("");
  const [applied, setApplied] = useState<{ zoneId?: number; maxLoadRatingT?: number }>({});
  const [filterErr, setFilterErr] = useState<{ zone?: string; max?: string }>({});
  const [thresholdText, setThresholdText] = useState("");
  const [editing, setEditing] = useState<Bridge | null>(null);

  const fetcher = useCallback(() => fetchBridgesPage({ page, limit: PAGE_SIZE, ...applied }), [page, applied]);
  const res = useResource(fetcher);
  const { reload, mutate, loading, error } = res;
  const rows = res.data?.data ?? null;
  const meta = res.data?.meta ?? null;
  const setRows = (fn: (l: Bridge[] | null) => Bridge[] | null) =>
    mutate((prev) => (prev ? { ...prev, data: fn(prev.data) ?? prev.data } : prev));

  function apply(ev: React.FormEvent) {
    ev.preventDefault();
    const zt = zoneDraft.trim();
    const zBad = zt !== "" && !/^\d+$/.test(zt);
    const z = zt === "" || zBad ? undefined : Number(zt);
    const m = posNumber(maxDraft);
    const e: typeof filterErr = {};
    if (zBad) e.zone = t("bridges.zoneInvalid");
    if (m === "bad") e.max = t("bridges.filterInvalid");
    setFilterErr(e);
    if (e.zone || e.max) return;
    setPage(1);
    setApplied({ zoneId: z, maxLoadRatingT: (m as number | null) ?? undefined });
  }

  function reset() {
    setZoneDraft("");
    setMaxDraft("");
    setFilterErr({});
    setPage(1);
    setApplied({});
  }

  async function save(b: Bridge, patch: BridgePatch) {
    setEditing(null);
    setRows((l) => l && l.map((x) => (x.segment_id === b.segment_id ? { ...x, ...patch } : x)));
    try {
      const fresh = await updateBridgeRating(b.segment_id, patch);
      // Keep our row shape (list rows and PATCH responses share the segment columns).
      setRows((l) => l && l.map((x) => (x.segment_id === b.segment_id ? { ...x, ...fresh } : x)));
      notify("success", t("bridgeEdit.saved", { id: b.segment_id }));
    } catch (e) {
      setRows((l) => l && l.map((x) => (x.segment_id === b.segment_id ? b : x)));
      notify("danger", t("bridgeEdit.failed", { id: b.segment_id }), e instanceof Error ? e.message : undefined);
    }
  }

  const thresholdParsed = posNumber(thresholdText);
  const threshold = typeof thresholdParsed === "number" ? thresholdParsed : null;
  const flagged = threshold == null ? 0 : (rows ?? []).filter((b) => (num(b.bridge_load_rating_t) ?? Infinity) < threshold).length;
  const tStr = threshold != null ? f.number(threshold, { maximumFractionDigits: 2 }) : "";
  const fmt2 = (v: string | number | null | undefined) => {
    const n = num(v);
    return n == null ? null : f.number(n, { maximumFractionDigits: 2 });
  };

  return (
    <>
      <PageHeader title={t("bridges.title")} description={`${t("bridges.description")} ${t("bridges.noMap")}`} />
      <div className="flex flex-col gap-4 px-4 py-4 lg:px-6">
        <form onSubmit={apply} noValidate className="flex flex-wrap items-start gap-3">
          <Field label={t("bridges.zone")} hint={t("bridges.zoneHint")} error={filterErr.zone} className="min-w-36 basis-40">
            <Input inputMode="numeric" value={zoneDraft} onChange={(e) => setZoneDraft(e.target.value)} />
          </Field>
          <Field label={t("bridges.maxRating")} hint={t("bridges.maxRatingHint")} error={filterErr.max} className="min-w-44 basis-52">
            <Input inputMode="decimal" value={maxDraft} onChange={(e) => setMaxDraft(e.target.value)} />
          </Field>
          <div className="flex items-center gap-2 pt-6">
            <Button type="submit" variant="secondary">{t("bridges.apply")}</Button>
            <Button type="button" variant="ghost" onClick={reset}>{t("bridges.reset")}</Button>
          </div>
          <Field label={t("bridges.threshold")} hint={t("bridges.thresholdHint")} error={thresholdParsed === "bad" ? t("bridges.filterInvalid") : undefined} className="min-w-44 basis-56">
            <Input inputMode="decimal" value={thresholdText} onChange={(e) => setThresholdText(e.target.value)} />
          </Field>
        </form>

        <p className="text-sm text-ink-2" aria-live="polite">
          {threshold == null
            ? t("bridges.thresholdOff")
            : flagged > 0
              ? t("bridges.flaggedCount", { count: flagged, t: tStr })
              : t("bridges.noneFlagged", { t: tStr })}
        </p>

        {error && rows ? <AdminError error={error} title={t("bridges.loadFailed")} onRetry={reload} className="py-2" /> : null}

        {!rows && loading ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label={c("states.loading")}>
            {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : !rows ? (
          <AdminError error={error} title={t("bridges.loadFailed")} onRetry={reload} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<HugeiconsIcon icon={BridgeIcon} size={28} aria-hidden="true" />}
            title={t("bridges.emptyTitle")}
            body={t("bridges.emptyBody")}
            action={<Button variant="secondary" onClick={reset}>{t("bridges.reset")}</Button>}
          />
        ) : (
          <Table aria-label={t("bridges.list")} aria-busy={loading}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("bridges.columns.segment")}</TableHead>
                <TableHead>{t("bridges.columns.name")}</TableHead>
                <TableHead numeric>{t("bridges.columns.zone")}</TableHead>
                <TableHead numeric>{t("bridges.columns.rating")}</TableHead>
                <TableHead numeric>{t("bridges.columns.height")}</TableHead>
                <TableHead>{t("bridges.columns.status")}</TableHead>
                <TableHead><span className="sr-only">{t("bridges.columns.actions")}</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((b) => {
                const rating = num(b.bridge_load_rating_t);
                const low = threshold != null && rating != null && rating < threshold;
                return (
                  <TableRow key={b.segment_id}>
                    <TableCell className="tabular-nums">{b.segment_id}</TableCell>
                    <TableCell className="min-w-36 break-words">
                      {b.name ?? t("bridges.unnamed")}
                      {b.highway ? <span className="block text-xs text-ink-3">{b.highway}</span> : null}
                    </TableCell>
                    <TableCell numeric>{b.zone_id ?? "—"}</TableCell>
                    <TableCell numeric>
                      <div className="flex flex-col items-end gap-1">
                        <span className="font-medium">{fmt2(b.bridge_load_rating_t) != null ? t("bridges.tonnes", { value: fmt2(b.bridge_load_rating_t)! }) : t("bridges.notRecorded")}</span>
                        {low ? <StateChip icon={Alert02Icon} tone="warn" label={t("bridges.below", { t: tStr })} /> : null}
                      </div>
                    </TableCell>
                    <TableCell numeric>{fmt2(b.max_height_m) != null ? t("bridges.metres", { value: fmt2(b.max_height_m)! }) : t("bridges.notRecorded")}</TableCell>
                    <TableCell>
                      {b.segment_state ? (
                        <StatusBadge status={b.segment_state.status} label={c(`segmentStatus.${b.segment_state.status}`)} size="sm" />
                      ) : (
                        <span className="text-xs text-ink-3">{t("bridges.noStatus")}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Button variant="secondary" size="sm" disabled={!canEdit} onClick={() => setEditing(b)} title={!canEdit ? t("bridges.editDisabled") : undefined}>
                        {t("bridges.edit")}
                        <span className="sr-only"> {canEdit ? t("bridges.editFor", { id: b.segment_id }) : t("bridges.editDisabled")}</span>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        {rows && meta ? <Pager page={meta.page} pages={meta.pages} total={meta.total} busy={loading} onPage={setPage} /> : null}
      </div>
      <EditBridgeDialog bridge={editing} onClose={() => setEditing(null)} onSave={(b, p) => void save(b, p)} />
    </>
  );
}
