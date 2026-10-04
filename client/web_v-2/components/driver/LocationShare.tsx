"use client";

import { useId } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Location01Icon } from "@hugeicons/core-free-icons";
import { Switch } from "@/components/ui/switch";
import { Panel, PanelBody } from "@/components/ui/panel";
import { useFormat, useT } from "@/lib/i18n";
import type { useLocationSharing } from "./useLocationSharing";

export function LocationShare({ share }: { share: ReturnType<typeof useLocationSharing> }) {
  const t = useT("driver");
  const f = useFormat();
  const id = useId();
  const unavailable = !share.supported;
  const disabled = unavailable || !share.ready;

  let status = t("gps.off");
  if (share.state === "starting") status = t("gps.starting");
  else if (share.state === "on") status = share.sendFailing ? t("gps.retrying") : share.lastSentAt ? t("gps.lastSent", { time: f.time(share.lastSentAt, { timeStyle: "medium" }) }) : t("gps.on");
  else if (share.state === "unavailable") status = t("gps.unavailable");

  return (
    <Panel>
      <PanelBody className="flex flex-col gap-2">
        <div className="flex items-start gap-3">
          <HugeiconsIcon icon={Location01Icon} size={24} aria-hidden="true" className="mt-0.5 shrink-0 text-ink" />
          <div className="min-w-0 flex-1">
            <label htmlFor={id} className="block break-words text-base font-semibold text-ink">{t("gps.label")}</label>
            <p id={`${id}-d`} className="break-words text-sm text-ink-2">{t("gps.help")}</p>
          </div>
          <Switch id={id} aria-describedby={`${id}-d ${id}-s`} checked={share.enabled} disabled={disabled} onCheckedChange={share.setEnabled} />
        </div>
        <p id={`${id}-s`} role="status" className="break-words text-sm font-medium text-ink">
          {unavailable ? t("gps.unsupported") : !share.ready ? t("gps.needsTrip") : status}
        </p>
        {share.state === "denied" ? (
          <p role="alert" className="break-words text-sm text-danger">{t("gps.denied")}</p>
        ) : null}
      </PanelBody>
    </Panel>
  );
}
