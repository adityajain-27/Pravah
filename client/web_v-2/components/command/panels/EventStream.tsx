"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { SeverityBadge, ALERT_SEVERITIES, type AlertSeverity } from "@/components/ui/badge";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Button } from "@/components/ui/button";
import { fetchAlerts } from "@/lib/api/alerts";
import { useDisruptionsStore } from "../disruptionsStore";
import { useFormat, useT } from "@/lib/i18n";
import { useRealtimeStore } from "@/store/realtimeStore";
import { cn } from "@/lib/utils";
import type { Alert } from "@/lib/types/api";
import { errorKind, normalizeConfidence, useNow } from "./shared";

const FRESH_MS = 2800;

export interface EventStreamProps {
  onSelectDisruption: (id: string) => void;
  className?: string;
}

export function EventStream({ onSelectDisruption, className }: EventStreamProps) {
  const t = useT("command");
  const tc = useT("common");
  const fmt = useFormat();
  const now = useNow();

  const live = useRealtimeStore((s) => s.alerts);
  const hydration = useRealtimeStore((s) => s.hydration);
  const [fallback, setFallback] = useState<Alert[]>([]);
  const [fallbackError, setFallbackError] = useState<unknown>(null);
  const [filter, setFilter] = useState<Set<AlertSeverity>>(new Set());
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [active, setActive] = useState(0);
  const seen = useRef<Set<number> | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // The realtime provider hydrates the store; only fall back to a direct read when that failed.
  const [retryNonce, setRetryNonce] = useState(0);
  useEffect(() => {
    if (hydration !== "error") return;
    let cancelled = false;
    fetchAlerts({ limit: 50 }).then(
      (r) => {
        if (cancelled) return;
        setFallback(r.data);
        setFallbackError(null);
      },
      (e: unknown) => {
        if (!cancelled) setFallbackError(e);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [hydration, retryNonce]);
  const loadFallback = useCallback(() => {
    setFallbackError(null);
    setRetryNonce((n) => n + 1);
  }, []);

  // Confidence is optional context; the feed still works if the shared fetch failed.
  const shared = useDisruptionsStore();
  const confidence = useMemo(() => {
    const m = new Map<number, number>();
    for (const d of shared.data) {
      if (d.status !== "active") continue;
      const c = normalizeConfidence(d.confidence);
      if (c != null) m.set(d.disruption_id, c);
    }
    return m;
  }, [shared.data]);

  const alerts = useMemo(() => {
    const ids = new Set(live.map((a) => a.alert_id));
    return [...live, ...fallback.filter((a) => !ids.has(a.alert_id))].sort(
      (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
    );
  }, [live, fallback]);

  // Highlight arrivals after the first render only (the initial list is not "new").
  useEffect(() => {
    if (hydration === "idle" || hydration === "loading") return;
    if (seen.current === null) {
      seen.current = new Set(live.map((a) => a.alert_id));
      return;
    }
    const arrived = live.filter((a) => !seen.current!.has(a.alert_id)).map((a) => a.alert_id);
    if (!arrived.length) return;
    arrived.forEach((id) => seen.current!.add(id));
    setFresh((f) => new Set([...f, ...arrived]));
    const timer = setTimeout(() => {
      setFresh((f) => {
        const next = new Set(f);
        arrived.forEach((id) => next.delete(id));
        return next;
      });
    }, FRESH_MS);
    return () => clearTimeout(timer);
  }, [live, hydration]);

  const visible = useMemo(() => (filter.size ? alerts.filter((a) => filter.has(a.severity)) : alerts), [alerts, filter]);
  const counts = useMemo(() => {
    const c: Record<AlertSeverity, number> = { info: 0, warning: 0, critical: 0, emergency: 0 };
    alerts.forEach((a) => (c[a.severity] += 1));
    return c;
  }, [alerts]);

  const toggle = (s: AlertSeverity) =>
    setFilter((f) => {
      const next = new Set(f);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });

  const activeIndex = Math.min(active, Math.max(0, visible.length - 1));
  const focusItem = (i: number) => {
    const idx = Math.min(visible.length - 1, Math.max(0, i));
    setActive(idx);
    listRef.current?.querySelectorAll<HTMLElement>("[data-row]")[idx]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key === "ArrowDown") focusItem(activeIndex + 1);
    else if (e.key === "ArrowUp") focusItem(activeIndex - 1);
    else if (e.key === "Home") focusItem(0);
    else if (e.key === "End") focusItem(visible.length - 1);
    else return;
    e.preventDefault();
  };

  const loading = (hydration === "idle" || hydration === "loading") && alerts.length === 0;
  const failed = hydration === "error" && alerts.length === 0 && fallbackError != null;

  return (
    <Panel rail density="compact" aria-labelledby="event-stream-title" className={cn("min-h-0", className)}>
      <PanelHeader className="flex-col items-stretch gap-2">
        <h2 id="event-stream-title" className="font-display text-base font-semibold text-ink">
          {t("events.title")}
        </h2>
        <div role="group" aria-label={t("events.filterLabel")} className="flex flex-wrap gap-1.5">
          {ALERT_SEVERITIES.map((s) => (
            <Button
              key={s}
              size="sm"
              variant={filter.has(s) ? "primary" : "secondary"}
              aria-pressed={filter.has(s)}
              onClick={() => toggle(s)}
            >
              {tc(`severity.${s}`)} ({fmt.number(counts[s])})
            </Button>
          ))}
        </div>
      </PanelHeader>
      <PanelBody className="p-0">
        {loading ? (
          <div className="flex flex-col gap-2 p-3" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : failed ? (
          <ErrorState
            kind={errorKind(fallbackError)}
            title={tc(`states.error.${errorKind(fallbackError)}.title`)}
            body={tc(`states.error.${errorKind(fallbackError)}.body`)}
            onRetry={loadFallback}
            retryLabel={tc("actions.retry")}
          />
        ) : visible.length === 0 ? (
          <EmptyState
            title={alerts.length ? t("events.emptyFiltered.title") : t("events.empty.title")}
            body={alerts.length ? t("events.emptyFiltered.body") : t("events.empty.body")}
            action={
              filter.size ? (
                <Button size="sm" variant="secondary" onClick={() => setFilter(new Set())}>
                  {t("events.clearFilter")}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul ref={listRef} onKeyDown={onKeyDown} aria-label={t("events.listLabel")} className="flex flex-col">
            {visible.map((a, i) => {
              const type = a.disruption_type ? t(`types.${a.disruption_type}`) : t(`alertTypes.${a.type}`);
              const title = a.disruption_title?.trim() || type;
              const conf = a.disruption_id != null ? confidence.get(a.disruption_id) : undefined;
              const linked = a.disruption_id != null;
              return (
                <li key={a.alert_id} className="border-b border-line last:border-b-0">
                  <button
                    type="button"
                    data-row
                    tabIndex={i === activeIndex ? 0 : -1}
                    aria-disabled={!linked || undefined}
                    onFocus={() => setActive(i)}
                    onClick={() => linked && onSelectDisruption(String(a.disruption_id))}
                    className={cn(
                      "flex w-full flex-col gap-1 px-3 py-2 text-start outline-none transition-colors duration-700",
                      "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
                      linked ? "cursor-pointer hover:bg-sunken" : "cursor-default",
                      fresh.has(a.alert_id) ? "animate-thread-in bg-gold/20" : "bg-transparent",
                    )}
                  >
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span
                        className={`inline-flex items-center rounded px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide border ${
                          (a.source ?? a.tag ?? "sachet").toLowerCase() === "sachet"
                            ? "bg-teal-50 text-teal-700 border-teal-200/60"
                            : "bg-purple-50 text-purple-700 border-purple-200/60"
                        }`}
                      >
                        {(a.source ?? a.tag ?? "sachet").toLowerCase()}
                      </span>
                      <SeverityBadge severity={a.severity} label={tc(`severity.${a.severity}`)} />
                      <span className="min-w-0 break-words text-xs font-medium text-ink">{type}</span>
                      <time dateTime={a.created_at} className="ms-auto text-xs text-ink-3">
                        {fmt.relative(a.created_at, now)}
                      </time>
                    </span>
                    {title !== type ? <span className="break-words text-sm text-ink">{title}</span> : null}
                    <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-2">
                      <span className="min-w-0 break-words">
                        {a.zone_name ? t("events.zone", { zone: a.zone_name }) : t("events.noZone")}
                      </span>
                      {conf != null ? (
                        <span className="tabular-nums">
                          {t("events.confidence", { value: fmt.number(conf, { style: "percent", maximumFractionDigits: 0 }) })}
                        </span>
                      ) : null}
                      {!linked ? <span>{t("events.noDisruption")}</span> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </PanelBody>
    </Panel>
  );
}
