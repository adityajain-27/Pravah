"use client";

import { useEffect, useRef, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, RouteIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { useAnnounce } from "@/components/ui/live-region";
import { useFormat, useT } from "@/lib/i18n";
import type { TripReroute } from "@/lib/types/api";

function signed(n: number, digits = 1) {
  return `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(digits)}`;
}

export function RerouteBanner({ reroute }: { reroute: TripReroute | null }) {
  const t = useT("driver");
  const c = useT("common");
  const f = useFormat();
  const announce = useAnnounce();
  const [dismissed, setDismissed] = useState<number | null>(null);
  const announced = useRef<number | null>(null);

  const dKm = reroute && reroute.new_distance_km !== null && reroute.previous_distance_km !== null ? reroute.new_distance_km - reroute.previous_distance_km : null;
  const dMin = reroute && reroute.new_duration_s !== null && reroute.previous_duration_s !== null ? (reroute.new_duration_s - reroute.previous_duration_s) / 60 : null;
  const parts = [
    dKm !== null ? t("reroute.km", { delta: signed(dKm) }) : null,
    dMin !== null ? t("reroute.min", { delta: signed(dMin, 0) }) : null,
  ].filter(Boolean);
  const detail = parts.length ? parts.join(" · ") : t("reroute.noDelta");

  useEffect(() => {
    if (!reroute || announced.current === reroute.reroute_id) return;
    announced.current = reroute.reroute_id;
    announce(`${t("reroute.title")}. ${detail}${reroute.reason ? `. ${reroute.reason}` : ""}`, "assertive");
  }, [reroute, detail, announce, t]);

  if (!reroute || dismissed === reroute.reroute_id) return null;

  return (
    <section aria-labelledby="reroute-heading" className="flex items-start gap-3 rounded-panel border-2 border-ink bg-sunken p-3">
      <HugeiconsIcon icon={RouteIcon} size={26} aria-hidden="true" className="mt-0.5 shrink-0 text-ink" />
      <div className="min-w-0 flex-1">
        <h2 id="reroute-heading" className="font-display text-lg font-semibold text-ink">
          {t("reroute.title")}
        </h2>
        <p className="break-words text-base font-medium text-ink">{detail}</p>
        <p className="break-words text-sm text-ink-2">{reroute.reason ?? t("reroute.noReason")}</p>
        <p className="text-xs text-ink-3">{f.time(reroute.created_at, { dateStyle: "medium", timeStyle: "short" })}</p>
      </div>
      <Button variant="ghost" iconOnly aria-label={`${c("actions.close")}: ${t("reroute.title")}`} className="min-h-11 min-w-11" onClick={() => setDismissed(reroute.reroute_id)}>
        <HugeiconsIcon icon={Cancel01Icon} size={20} aria-hidden="true" />
      </Button>
    </section>
  );
}
