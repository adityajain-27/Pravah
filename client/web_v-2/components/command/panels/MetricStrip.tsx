"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KpiTile } from "@/components/ui/kpi-tile";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useDebouncedAlertId, useDisruptionsStore } from "../disruptionsStore";
import { fetchSegmentState } from "@/lib/api/network";
import { fetchFieldReports } from "@/lib/api/fieldReports";
import { ApiError, http } from "@/lib/api/http";
import { useFormat, useT } from "@/lib/i18n";
import { useRealtimeStore } from "@/store/realtimeStore";
import { cn } from "@/lib/utils";
import { REPORT_ROLES, TRIP_VIEW_ROLES, useCountUp, useRole } from "./shared";

/** Whole NE-India extent. /roads/state is a public read and caps at 5000 rows, so counts can be partial. */
const REGION = { min_lon: 88, min_lat: 21.5, max_lon: 97.5, max_lat: 29.5 };
const STATE_ROW_CAP = 5000;
const REFRESH_MS = 60_000;

type Phase = "loading" | "ready" | "error" | "forbidden";
type Metric<T> = { phase: Phase; value: T | null; updatedAt: number | null; refreshFailed: boolean; reload: () => void };

/** Loads `load()` on mount, every minute, and whenever `trigger` changes. Keeps the last good value on failure. */
function useMetric<T>(load: () => Promise<T>, enabled: boolean, trigger: unknown): Metric<T> {
  const [state, setState] = useState<{ phase: Phase; value: T | null; updatedAt: number | null; refreshFailed: boolean }>({
    phase: enabled ? "loading" : "forbidden",
    value: null,
    updatedAt: null,
    refreshFailed: false,
  });
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const run = () => {
      loadRef.current().then(
        (value) => {
          if (!cancelled) setState({ phase: "ready", value, updatedAt: Date.now(), refreshFailed: false });
        },
        (e: unknown) => {
          if (cancelled) return;
          const forbidden = e instanceof ApiError && (e.status === 403 || e.status === 401);
          setState((s) =>
            s.value != null && !forbidden
              ? { ...s, refreshFailed: true }
              : { phase: forbidden ? "forbidden" : "error", value: null, updatedAt: null, refreshFailed: false },
          );
        },
      );
    };
    run();
    const id = setInterval(run, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [enabled, trigger, nonce]);

  return enabled ? { ...state, reload } : { phase: "forbidden", value: null, updatedAt: null, refreshFailed: false, reload };
}

function Count({ n }: { n: number }) {
  const shown = useCountUp(n);
  const fmt = useFormat();
  return <span>{fmt.number(shown ?? n)}</span>;
}

type TileProps = {
  label: string;
  metric: { phase: Phase; value: number | null; updatedAt: number | null; refreshFailed: boolean; reload: () => void };
  delta?: string;
};

function Tile({ label, metric, delta }: TileProps) {
  const t = useT("command");
  const fmt = useFormat();
  const tc = useT("common");
  const { phase, value, updatedAt, refreshFailed, reload } = metric;
  const loading = phase === "loading";
  const na = phase === "error" || phase === "forbidden";
  const updated = updatedAt
    ? t("metrics.updated", { time: fmt.time(updatedAt, { timeStyle: "medium" }) }) + (refreshFailed ? ` ${t("metrics.refreshFailed")}` : "")
    : phase === "forbidden"
      ? t("metrics.forbidden")
      : t("metrics.neverLoaded");

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          tabIndex={0}
          role="group"
          aria-label={label}
          className="min-w-0 rounded-panel outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <KpiTile
            className="h-full min-h-[6.75rem]"
            label={label}
            loading={loading}
            value={
              na || value == null ? (
                <span className="flex flex-wrap items-center gap-2 font-ui text-base font-medium text-ink-2">
                  {t("metrics.na")}
                  {phase === "error" ? (
                    <Button size="sm" variant="ghost" onClick={reload}>
                      {tc("actions.retry")}
                    </Button>
                  ) : null}
                </span>
              ) : (
                <Count n={value} />
              )
            }
            delta={!loading && !na ? delta : undefined}
          />
          <span className="sr-only">{updated}</span>
        </div>
      </TooltipTrigger>
      <TooltipContent>{updated}</TooltipContent>
    </Tooltip>
  );
}

export function MetricStrip({ className }: { className?: string } = {}) {
  const t = useT("command");
  const role = useRole();
  const alerts = useRealtimeStore((s) => s.alerts);
  const unread = useRealtimeStore((s) => s.unread);
  const hydration = useRealtimeStore((s) => s.hydration);
  const lastSyncedAt = useRealtimeStore((s) => s.lastSyncedAt);
  const newest = useDebouncedAlertId();

  const canTrips = role != null && TRIP_VIEW_ROLES.includes(role);
  const canReports = role != null && REPORT_ROLES.includes(role);

  const ds = useDisruptionsStore();
  const active: Metric<number> = useMemo(
    () => ({
      phase: ds.updatedAt !== null ? "ready" : ds.error ? "error" : "loading",
      value: ds.updatedAt !== null ? ds.data.filter((d) => d.status === "active").length : null,
      updatedAt: ds.updatedAt,
      refreshFailed: ds.updatedAt !== null && !!ds.error,
      reload: ds.reload,
    }),
    [ds.data, ds.error, ds.updatedAt, ds.reload],
  );
  const segments = useMetric(
    async () => {
      const rows = await fetchSegmentState(REGION);
      let impassable = 0;
      let heavy = 0;
      for (const r of rows) {
        if (r.status === "impassable") impassable++;
        else if (r.status === "heavy_avoid") heavy++;
      }
      return { impassable, heavy, partial: rows.length >= STATE_ROW_CAP };
    },
    true,
    newest,
  );
  const trips = useMetric(
    async () => (await http.paginated<unknown[]>("/deliveries?status=in_transit&limit=1")).meta.total,
    canTrips,
    newest,
  );
  const pending = useMetric(async () => (await fetchFieldReports({ status: "pending", limit: 1 })).meta.total, canReports, newest);

  const partial = segments.value?.partial ? t("metrics.partial", { n: STATE_ROW_CAP }) : undefined;
  const critical = alerts.filter((a) => a.severity === "critical" || a.severity === "emergency").length;
  const alertsPhase: Phase = hydration === "error" && alerts.length === 0 ? "error" : hydration === "ready" || alerts.length > 0 ? "ready" : "loading";

  return (
    <TooltipProvider>
      <section aria-label={t("metrics.title")} className={cn("grid grid-cols-2 gap-2 md:grid-cols-3 2xl:grid-cols-6", className)}>
        <Tile label={t("metrics.activeDisruptions")} metric={active} />
        <Tile
          label={t("metrics.impassable")}
          metric={{ ...segments, value: segments.value?.impassable ?? null }}
          delta={partial}
        />
        <Tile
          label={t("metrics.heavyAvoid")}
          metric={{ ...segments, value: segments.value?.heavy ?? null }}
          delta={partial}
        />
        <Tile label={t("metrics.tripsInTransit")} metric={trips} />
        {canReports ? <Tile label={t("metrics.pendingReports")} metric={pending} /> : null}
        <Tile
          label={t("metrics.unreadAlerts")}
          metric={{
            phase: alertsPhase,
            value: alertsPhase === "ready" ? unread : null,
            updatedAt: lastSyncedAt,
            refreshFailed: false,
            reload: () => undefined,
          }}
          delta={t("metrics.criticalCount", { n: critical })}
        />
      </section>
    </TooltipProvider>
  );
}
