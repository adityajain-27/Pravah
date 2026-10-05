"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Wifi01Icon, WifiDisconnected01Icon, Loading03Icon } from "@hugeicons/core-free-icons";
import { useFormat, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useRealtimeStore } from "@/store/realtimeStore";

/** Connection state as icon + text (never colour alone) plus the last data refresh time. */
export function StatusPill({ updatedAt }: { updatedAt: number | null }) {
  const t = useT("command");
  const fmt = useFormat();
  const status = useRealtimeStore((s) => s.status);
  const icon = status === "live" ? Wifi01Icon : status === "offline" ? WifiDisconnected01Icon : Loading03Icon;
  return (
    <div
      role="status"
      className="inline-flex min-h-8 max-w-full flex-wrap items-center gap-x-2 rounded-control border border-line bg-surface px-2.5 py-1 text-xs text-ink shadow-float"
    >
      <span className="inline-flex items-center gap-1 font-medium">
        <HugeiconsIcon
          icon={icon}
          size={14}
          strokeWidth={2}
          aria-hidden="true"
          className={cn(status === "connecting" && "motion-safe:animate-spin")}
        />
        {t(`canvas.connection.${status}`)}
      </span>
      {updatedAt ? <span className="text-ink-2">{t("canvas.updated", { time: fmt.time(updatedAt) })}</span> : null}
    </div>
  );
}
