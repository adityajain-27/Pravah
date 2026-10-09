"use client";

import { useState } from "react";
import Link from "next/link";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SeverityBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { toast } from "@/components/ui/toast";
import { Skeleton } from "@/components/ui/skeleton";
import { useOnline } from "@/components/ui/offline-banner";
import { hydrateRealtime } from "@/components/providers/RealtimeProvider";
import { fetchMyNotifications, markNotificationRead } from "@/lib/api/ops";
import { useRealtimeStore } from "@/store/realtimeStore";
import { useFormat, useT } from "@/lib/i18n";
import type { Alert } from "@/lib/types/api";

function AlertRow({ alert, onNavigate }: { alert: Alert; onNavigate: () => void }) {
  const t = useT("shell");
  const tc = useT("common");
  const fmt = useFormat();
  const type = alert.disruption_type ? t(`alerts.disruption.${alert.disruption_type}`) : t(`alerts.type.${alert.type}`);
  const title = alert.disruption_title?.trim() || type;
  const tag = (alert.source ?? alert.tag ?? "sachet").toLowerCase();
  const isSachet = tag === "sachet";
  return (
    <li className="flex flex-col gap-1.5 border-b border-line py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span
          className={`inline-flex items-center rounded px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide border ${
            isSachet
              ? "bg-teal-50 text-teal-700 border-teal-200/60"
              : "bg-purple-50 text-purple-700 border-purple-200/60"
          }`}
        >
          {tag}
        </span>
        <SeverityBadge severity={alert.severity} label={tc(`severity.${alert.severity}`)} />
        <span className="min-w-0 break-words text-xs text-ink-2">{t(`alerts.type.${alert.type}`)}</span>
        <time dateTime={alert.created_at} className="ms-auto text-xs text-ink-3">
          {fmt.relative(alert.created_at)}
        </time>
      </div>
      <p className="break-words text-sm font-medium text-ink">{title}</p>
      <p className="break-words text-xs text-ink-2">{alert.zone_name ? t("alerts.zone", { zone: alert.zone_name }) : t("alerts.noZone")}</p>
      {alert.disruption_id != null ? (
        <Link
          href={`/disruptions/${alert.disruption_id}`}
          onClick={onNavigate}
          className="inline-flex min-h-8 items-center self-start text-sm font-medium text-ink underline decoration-brand decoration-2 underline-offset-4 outline-none hover:decoration-gold focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
        >
          {t("alerts.viewDisruption")}
        </Link>
      ) : null}
    </li>
  );
}

export function AlertFeedSheet() {
  const t = useT("shell");
  const tc = useT("common");
  const open = useRealtimeStore((s) => s.feedOpen);
  const setOpen = useRealtimeStore((s) => s.setFeedOpen);
  const alerts = useRealtimeStore((s) => s.alerts);
  const unread = useRealtimeStore((s) => s.unread);
  const hydration = useRealtimeStore((s) => s.hydration);
  const status = useRealtimeStore((s) => s.status);
  const online = useOnline();
  const [marking, setMarking] = useState(false);

  async function markAll() {
    setMarking(true);
    // Only clear the local counter when the server accepted every mark.
    try {
      const rows = await fetchMyNotifications(50);
      const results = await Promise.allSettled(
        rows.filter((n) => n.read_at == null).map((n) => markNotificationRead(n.notification_id)),
      );
      if (results.some((r) => r.status === "rejected")) throw new Error("mark failed");
      useRealtimeStore.getState().markAllRead();
    } catch {
      toast({ title: t("alerts.markFailed"), tone: "danger", toneLabel: t("alerts.errorTone") });
    } finally {
      setMarking(false);
    }
  }

  const loading = (hydration === "idle" || hydration === "loading") && alerts.length === 0;
  const failed = hydration === "error";

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent closeLabel={tc("actions.close")}>
        <SheetHeader>
          <SheetTitle>{t("alerts.title")}</SheetTitle>
          <SheetDescription>{t("alerts.description")}</SheetDescription>
        </SheetHeader>
        {!online || status === "offline" ? (
          <p role="status" className="rounded-control border border-line-strong bg-sunken px-3 py-2 text-sm text-ink">
            {t("alerts.offline")}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-ink-2">{unread > 0 ? t("alerts.unread", { count: unread }) : t("alerts.allRead")}</p>
          <Button variant="secondary" size="sm" disabled={unread === 0} loading={marking} onClick={() => void markAll()}>
            {t("alerts.markAllRead")}
          </Button>
        </div>
        {loading ? (
          <div role="status" aria-label={t("alerts.loading")} className="flex flex-col gap-3">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
        ) : failed && alerts.length === 0 ? (
          <ErrorState
            kind="unavailable"
            title={t("alerts.loadError")}
            body={t("alerts.loadErrorBody")}
            onRetry={() => void hydrateRealtime()}
            retryLabel={tc("actions.retry")}
          />
        ) : alerts.length === 0 ? (
          <EmptyState title={t("alerts.empty")} body={t("alerts.emptyBody")} />
        ) : (
          <ul className="flex flex-col">
            {alerts.map((a) => (
              <AlertRow key={a.alert_id} alert={a} onNavigate={() => setOpen(false)} />
            ))}
          </ul>
        )}
      </SheetContent>
    </Sheet>
  );
}
