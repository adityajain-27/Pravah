"use client";

import { useMemo } from "react";
import { SeverityBadge } from "@/components/ui/badge";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { useFormat, useT } from "@/lib/i18n";
import { useRealtimeStore } from "@/store/realtimeStore";

/** Top 3 recent critical/emergency alerts (this trip's, or network-wide ones with no trip). */
export function AlertsStrip({ tripId }: { tripId: number | null }) {
  const t = useT("driver");
  const c = useT("common");
  const s = useT("shell");
  const f = useFormat();
  const alerts = useRealtimeStore((st) => st.alerts);
  const top = useMemo(
    () =>
      alerts
        .filter((a) => (a.severity === "critical" || a.severity === "emergency") && (a.trip_id === null || a.trip_id === tripId))
        .slice(0, 3),
    [alerts, tripId],
  );

  return (
    <Panel header={<PanelHeader><h2 className="font-display text-base font-semibold text-ink">{t("alerts.title")}</h2></PanelHeader>}>
      <PanelBody>
        {top.length === 0 ? (
          <p className="text-base text-ink-2">{t("alerts.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {top.map((a) => {
              const type = a.disruption_type ? s(`alerts.disruption.${a.disruption_type}`) : s(`alerts.type.${a.type}`);
              return (
                <li key={a.alert_id} className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={a.severity} label={c(`severity.${a.severity}`)} />
                    <time dateTime={a.created_at} className="ms-auto text-xs text-ink-3">{f.relative(a.created_at)}</time>
                  </div>
                  <p className="break-words text-base font-medium text-ink">{a.disruption_title?.trim() || type}</p>
                  <p className="break-words text-sm text-ink-2">{a.zone_name ?? s("alerts.noZone")}</p>
                </li>
              );
            })}
          </ul>
        )}
      </PanelBody>
    </Panel>
  );
}
