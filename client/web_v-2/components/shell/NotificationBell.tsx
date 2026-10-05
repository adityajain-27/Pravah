"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Notification01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { AlertFeedSheet } from "./AlertFeedSheet";
import { useRealtimeStore } from "@/store/realtimeStore";
import { useFormat, useT } from "@/lib/i18n";

export function NotificationBell() {
  const t = useT("shell");
  const fmt = useFormat();
  const unread = useRealtimeStore((s) => s.unread);
  const setOpen = useRealtimeStore((s) => s.setFeedOpen);
  return (
    <>
      <Button
        variant="ghost"
        iconOnly
        className="relative"
        aria-label={unread > 0 ? t("bell.labelUnread", { count: unread }) : t("bell.label")}
        onClick={() => setOpen(true)}
      >
        <HugeiconsIcon icon={Notification01Icon} size={18} strokeWidth={2} aria-hidden="true" />
        {unread > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -end-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full border-2 border-surface bg-ink px-1 text-2xs font-bold leading-4 text-on-ink"
          >
            {unread > 99 ? t("bell.overflow") : fmt.number(unread)}
          </span>
        ) : null}
      </Button>
      <AlertFeedSheet />
    </>
  );
}
