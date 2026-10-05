"use client";

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon, ArrowReloadHorizontalIcon } from "@hugeicons/core-free-icons";
import { PageHeader } from "@/components/shell/PageHeader";
import { fetchFieldReports, setFieldReportStatus } from "@/lib/api/fieldReports";
import { ApiError } from "@/lib/api/http";
import type { DisruptionOrReportType, FieldReportStatus } from "@/lib/types/api";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Field } from "@/components/ui/field";
import { Kbd } from "@/components/ui/kbd";
import { Panel } from "@/components/ui/panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import { useAnnounce } from "@/components/ui/live-region";
import { useFormat, useT } from "@/lib/i18n";
import { errorKind } from "@/components/situational/errorKind";
import { useLoad } from "@/components/situational/useLoad";
import { useAuthStore } from "@/store/authStore";
import { useRealtimeStore } from "@/store/realtimeStore";
import { ReportSeverity, ReportStatusBadge } from "./badges";
import { ReportDetail } from "./ReportDetail";
import { REPORT_TYPES, VERIFIER_ROLES, type TriageReport } from "./types";

const PAGE_SIZE = 20;
const STATUSES: FieldReportStatus[] = ["pending", "confirmed", "rejected"];

function useIsDesktop() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(min-width: 1024px)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => true,
  );
}

export function ReportsTriage() {
  const t = useT("reports");
  const tc = useT("common");
  const f = useFormat();
  const announce = useAnnounce();
  const role = useAuthStore((s) => s.user?.role);
  const canAct = !!role && (VERIFIER_ROLES as readonly string[]).includes(role);
  const desktop = useIsDesktop();

  const [status, setStatus] = useState<FieldReportStatus>("pending");
  const [type, setType] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Optimistic decisions, keyed by report id.
  const [overrides, setOverrides] = useState<Record<number, "confirmed" | "rejected">>({});
  const [busy, setBusy] = useState<Set<number>>(new Set());

  const { data, error, loading, reload } = useLoad(
    () =>
      fetchFieldReports({
        status,
        type: type === "all" ? undefined : (type as DisruptionOrReportType),
        page,
        limit: PAGE_SIZE,
      }),
    [status, type, page],
  );

  const meta = data?.meta;
  const all = useMemo(() => (data?.data ?? []) as TriageReport[], [data]);
  // Guard against a server that ignores the status filter: hide only reports that
  // explicitly report a different status and were not decided in this session.
  const rows = useMemo(
    () => all.filter((r) => overrides[r.report_id] || !r.status || r.status === status),
    [all, overrides, status],
  );
  const effStatus = useCallback(
    (r: TriageReport) => overrides[r.report_id] ?? r.status ?? null,
    [overrides],
  );
  const selected = rows.find((r) => r.report_id === selectedId) ?? null;

  // ---- live "new reports" bar -------------------------------------------
  const alerts = useRealtimeStore((s) => s.alerts);
  const hydration = useRealtimeStore((s) => s.hydration);
  const [baseline, setBaseline] = useState<Set<number> | null>(null);
  if (hydration === "ready" && baseline === null) setBaseline(new Set(alerts.map((a) => a.alert_id)));
  // Field reports surface as disruption alerts; count only new ones that name a hazard type.
  const newCount = baseline ? alerts.filter((a) => !baseline.has(a.alert_id) && a.disruption_type !== null).length : 0;

  const refresh = () => {
    setBaseline(new Set(alerts.map((a) => a.alert_id)));
    setOverrides({});
    reload();
    announce(t("live.refreshed"));
  };

  // ---- selection + keyboard ---------------------------------------------
  const listRef = useRef<HTMLDivElement>(null);
  const focusRow = (id: number) =>
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-row-btn="${id}"]`)?.focus());

  const move = (delta: number) => {
    if (!rows.length) return;
    const i = rows.findIndex((r) => r.report_id === selectedId);
    const next = rows[Math.min(rows.length - 1, Math.max(0, i < 0 ? 0 : i + delta))];
    setSelectedId(next.report_id);
    focusRow(next.report_id);
  };

  const decide = async (id: number, next: "confirmed" | "rejected") => {
    if (busy.has(id) || !canAct) return;
    const label = t(`type.${rows.find((r) => r.report_id === id)?.type ?? "other"}`);
    setBusy((s) => new Set(s).add(id));
    setOverrides((o) => ({ ...o, [id]: next }));
    // Move the cursor on so the officer can keep triaging.
    const i = rows.findIndex((r) => r.report_id === id);
    const following = rows.slice(i + 1).find((r) => !overrides[r.report_id] && (!r.status || r.status === "pending"));
    if (following && desktop) { setSelectedId(following.report_id); focusRow(following.report_id); }
    try {
      await setFieldReportStatus(id, next);
      toast({
        tone: "success",
        toneLabel: t("toast.successLabel"),
        title: next === "confirmed" ? t("toast.confirmed", { type: label }) : t("toast.rejected", { type: label }),
      });
      announce(next === "confirmed" ? t("toast.confirmed", { type: label }) : t("toast.rejected", { type: label }));
    } catch (e) {
      setOverrides((o) => { const n = { ...o }; delete n[id]; return n; });
      const msg = e instanceof ApiError ? e.message : t("toast.networkError");
      const conflict = e instanceof ApiError && e.status === 409;
      toast({
        tone: "danger",
        toneLabel: t("toast.errorLabel"),
        title: next === "confirmed" ? t("toast.confirmFailed") : t("toast.rejectFailed"),
        description: conflict ? `${t("toast.conflict")} ${msg}` : msg,
        duration: 10000,
      });
      setSelectedId(id);
    } finally {
      setBusy((s) => { const n = new Set(s); n.delete(id); return n; });
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement;
    if (el.closest("input, textarea, select, [role=combobox]")) return;
    if (e.key === "j") { e.preventDefault(); move(1); }
    else if (e.key === "k") { e.preventDefault(); move(-1); }
    else if ((e.key === "c" || e.key === "r") && selected && canAct) {
      const s = effStatus(selected);
      if (s === "confirmed" || s === "rejected") return;
      e.preventDefault();
      void decide(selected.report_id, e.key === "c" ? "confirmed" : "rejected");
    }
  };

  const select = (id: number) => {
    setSelectedId(id);
    if (!desktop) setSheetOpen(true);
  };

  const changeFilter = (fn: () => void) => { fn(); setPage(1); setSelectedId(null); setOverrides({}); };

  // ---- render -----------------------------------------------------------
  let body: React.ReactNode;
  if (loading && data === null && !error) {
    body = <Skeleton className="h-96 w-full" />;
  } else if (error && data === null) {
    const k = errorKind(error);
    body = (
      <ErrorState
        kind={k}
        title={tc(`states.error.${k}.title`)}
        body={error instanceof ApiError && k === "generic" ? error.message : tc(`states.error.${k}.body`)}
        onRetry={reload}
        retryLabel={tc("actions.retry")}
      />
    );
  } else if (rows.length === 0) {
    const clear = status === "pending" && type === "all";
    body = (
      <EmptyState
        icon={clear ? <HugeiconsIcon icon={CheckmarkCircle02Icon} size={28} /> : undefined}
        title={clear ? t("empty.clearTitle") : t("empty.noMatchTitle")}
        body={clear ? t("empty.clearBody") : t("empty.noMatchBody")}
        action={
          <Button variant="secondary" onClick={refresh}>
            <HugeiconsIcon icon={ArrowReloadHorizontalIcon} size={16} aria-hidden="true" />
            {tc("actions.refresh")}
          </Button>
        }
      />
    );
  } else {
    body = (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div ref={listRef} onKeyDown={onKeyDown} className="min-w-0">
          <p className="mb-2 hidden flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2 lg:flex">
            <span>{t("keys.hint")}</span>
            <span className="inline-flex items-center gap-1"><Kbd>j</Kbd><Kbd>k</Kbd> {t("keys.move")}</span>
            {canAct ? (
              <>
                <span className="inline-flex items-center gap-1"><Kbd>c</Kbd> {t("keys.confirm")}</span>
                <span className="inline-flex items-center gap-1"><Kbd>r</Kbd> {t("keys.reject")}</span>
              </>
            ) : null}
          </p>
          <div className="rounded-panel border border-line bg-surface" aria-busy={loading}>
            <Table density="compact" aria-label={t("list.label")}>
              <TableHeader sticky>
                <TableRow>
                  <TableHead>{t("list.type")}</TableHead>
                  <TableHead>{t("list.severity")}</TableHead>
                  <TableHead>{t("list.status")}</TableHead>
                  <TableHead>{t("list.captured")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.report_id} selected={r.report_id === selectedId}>
                    <TableCell>
                      <button
                        type="button"
                        data-row-btn={r.report_id}
                        aria-current={r.report_id === selectedId ? "true" : undefined}
                        onClick={() => select(r.report_id)}
                        className="min-h-8 rounded-control text-start font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
                      >
                        {t(`type.${r.type}`)}
                        <span className="sr-only"> #{r.report_id}</span>
                      </button>
                    </TableCell>
                    <TableCell><ReportSeverity severity={r.severity} /></TableCell>
                    <TableCell><ReportStatusBadge status={effStatus(r)} /></TableCell>
                    <TableCell className="text-ink-2">
                      <time dateTime={r.captured_at} title={f.date(r.captured_at, { dateStyle: "medium", timeStyle: "short" })}>
                        {f.relative(r.captured_at)}
                      </time>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {meta ? (
            <nav aria-label={t("pager.label")} className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-ink-2">{t("pager.summary", { page: meta.page, pages: Math.max(1, meta.pages), total: f.number(meta.total) })}</p>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={meta.page <= 1 || loading} onClick={() => { setPage((p) => p - 1); setSelectedId(null); }}>
                  {tc("actions.back")}
                </Button>
                <Button variant="secondary" size="sm" disabled={!meta.hasNext || loading} onClick={() => { setPage((p) => p + 1); setSelectedId(null); }}>
                  {tc("actions.next")}
                </Button>
              </div>
            </nav>
          ) : null}
        </div>

        {desktop ? (
          <Panel rail className="self-start lg:sticky lg:top-4" aria-label={t("detail.label")}>
            <div className="max-h-[calc(100dvh-8rem)] overflow-y-auto overscroll-contain p-4">
              {selected ? (
                <ReportDetail report={selected} status={effStatus(selected)} canAct={canAct} busy={busy.has(selected.report_id)} onDecide={decide} />
              ) : (
                <EmptyState title={t("detail.selectTitle")} body={t("detail.selectBody")} />
              )}
            </div>
          </Panel>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="flex flex-col gap-4 px-4 py-4 lg:px-6">
        {newCount > 0 ? (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line-strong bg-sunken px-3 py-2 text-sm text-ink">
            <span>{t("live.new", { n: newCount })}</span>
            <Button size="sm" variant="secondary" onClick={refresh}>{t("live.refresh")}</Button>
          </div>
        ) : null}
        {error && data !== null ? (
          <p role="status" className="rounded-control border border-line bg-sunken px-3 py-2 text-sm text-ink-2">
            {t("staleNotice")} <Button variant="link" onClick={reload}>{tc("actions.retry")}</Button>
          </p>
        ) : null}

        <div className="flex flex-wrap items-end gap-3">
          <Field label={t("filters.status")} className="min-w-40">
            <Select value={status} onValueChange={(v) => changeFilter(() => setStatus(v as FieldReportStatus))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{t(`status.${s}`)}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label={t("filters.type")} className="min-w-44">
            <Select value={type} onValueChange={(v) => changeFilter(() => setType(v))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("filters.allTypes")}</SelectItem>
                {REPORT_TYPES.map((x) => <SelectItem key={x} value={x}>{t(`type.${x}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Button variant="ghost" onClick={refresh} className="ms-auto">
            <HugeiconsIcon icon={ArrowReloadHorizontalIcon} size={16} aria-hidden="true" />
            {tc("actions.refresh")}
          </Button>
        </div>

        {body}
      </div>

      {!desktop ? (
        <Sheet open={sheetOpen && !!selected} onOpenChange={setSheetOpen}>
          <SheetContent side="bottom" closeLabel={tc("actions.close")}>
            <SheetHeader>
              <SheetTitle>{t("detail.label")}</SheetTitle>
              <SheetDescription className="sr-only">{t("detail.sheetDescription")}</SheetDescription>
            </SheetHeader>
            {selected ? (
              <ReportDetail report={selected} status={effStatus(selected)} canAct={canAct} busy={busy.has(selected.report_id)} onDecide={decide} />
            ) : null}
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}
