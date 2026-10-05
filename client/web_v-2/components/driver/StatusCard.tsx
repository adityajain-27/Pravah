"use client";

import { useState } from "react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import {
  AlertDiamondIcon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  ShippingTruck01Icon,
  UserCheck01Icon,
  WifiDisconnected01Icon,
} from "@hugeicons/core-free-icons";
import { StateChip } from "@/components/logistics/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Panel, PanelBody } from "@/components/ui/panel";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { TripStatus } from "@/lib/types/api";

const ICON: Record<TripStatus, IconSvgElement> = {
  assigned: UserCheck01Icon,
  in_transit: ShippingTruck01Icon,
  delayed: AlertDiamondIcon,
  delivered: CheckmarkCircle02Icon,
};

const STEPS = ["assigned", "in_transit", "delivered"] as const;
const STEP_AT: Record<TripStatus, number> = { assigned: 0, in_transit: 1, delayed: 1, delivered: 2 };

const BIG = "min-h-14 w-full text-lg font-semibold";

export function StatusCard({
  tripId,
  status,
  sending,
  queuedAt,
  onChange,
}: {
  tripId: number;
  status: TripStatus;
  /** Target currently being sent (buttons show a spinner). */
  sending: TripStatus | null;
  /** Set when the status shown is waiting in the offline queue. */
  queuedAt: number | null;
  onChange: (next: TripStatus) => void;
}) {
  const t = useT("driver");
  const c = useT("common");
  const [confirm, setConfirm] = useState(false);
  const at = STEP_AT[status];
  const disabled = sending !== null;

  return (
    <Panel rail aria-labelledby="trip-status-heading">
      <PanelBody className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-ink-2">{t("trip.number", { id: tripId })}</p>
          {queuedAt !== null ? (
            <StateChip icon={WifiDisconnected01Icon} tone="warn" label={t("queue.chip")} />
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className={cn(
              "flex size-14 shrink-0 items-center justify-center rounded-panel border-2 border-ink",
              status === "delayed" ? "bg-sunken text-ink" : "bg-ink text-on-ink",
            )}
          >
            <HugeiconsIcon icon={ICON[status]} size={32} />
          </span>
          <div className="min-w-0">
            <h2 id="trip-status-heading" className="break-words font-display text-2xl font-bold leading-tight text-ink">
              {t(`status.${status}`)}
            </h2>
            <p className="break-words text-base text-ink-2">{t(`statusHelp.${status}`)}</p>
          </div>
        </div>

        <ol className="grid grid-cols-3 gap-2" aria-label={t("steps.label")}>
          {STEPS.map((s, i) => {
            const state = i < at || (i === at && status === "delivered") ? "done" : i === at ? "current" : "upcoming";
            const label = s === "in_transit" && status === "delayed" ? t("status.delayed") : t(`status.${s}`);
            return (
              <li key={s} aria-current={state === "current" ? "step" : undefined} className="flex min-w-0 flex-col items-center gap-1 text-center">
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-10 items-center justify-center",
                    state === "done" && "rounded-full border-2 border-ink bg-sunken text-ink",
                    state === "current" && "rounded-control border-2 border-ink bg-ink text-on-ink ring-2 ring-brand ring-offset-2 ring-offset-surface",
                    state === "upcoming" && "rounded-full border-2 border-dashed border-line-strong text-ink-3",
                  )}
                >
                  <HugeiconsIcon
                    icon={state === "done" ? CheckmarkCircle02Icon : state === "current" ? (s === "in_transit" && status === "delayed" ? AlertDiamondIcon : ICON[s]) : Clock01Icon}
                    size={22}
                  />
                </span>
                <span className={cn("break-words text-sm leading-tight", state === "upcoming" ? "text-ink-3" : "font-semibold text-ink")}>{label}</span>
                <span className="text-xs text-ink-2">{t(`steps.${state}`)}</span>
              </li>
            );
          })}
        </ol>

        {status === "delivered" ? (
          <p className="flex items-center gap-2 text-base font-medium text-ink">
            <HugeiconsIcon icon={CheckmarkCircle02Icon} size={22} aria-hidden="true" />
            {t("actions.done")}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {status === "assigned" ? (
              <Button size="lg" className={BIG} loading={sending === "in_transit"} disabled={disabled} onClick={() => onChange("in_transit")}>
                <HugeiconsIcon icon={ShippingTruck01Icon} size={24} aria-hidden="true" />
                {t("actions.start")}
              </Button>
            ) : (
              <>
                <Button size="lg" className={BIG} loading={sending === "delivered"} disabled={disabled} onClick={() => setConfirm(true)}>
                  <HugeiconsIcon icon={CheckmarkCircle02Icon} size={24} aria-hidden="true" />
                  {t("actions.deliver")}
                </Button>
                {/* Separated so a glove-sized tap on one cannot hit the other. */}
                <div className="mt-2 border-t border-line pt-4">
                  {status === "in_transit" ? (
                    <Button size="lg" variant="secondary" className={BIG} loading={sending === "delayed"} disabled={disabled} onClick={() => onChange("delayed")}>
                      <HugeiconsIcon icon={AlertDiamondIcon} size={24} aria-hidden="true" />
                      {t("actions.delay")}
                    </Button>
                  ) : (
                    <Button size="lg" variant="secondary" className={BIG} loading={sending === "in_transit"} disabled={disabled} onClick={() => onChange("in_transit")}>
                      <HugeiconsIcon icon={ShippingTruck01Icon} size={24} aria-hidden="true" />
                      {t("actions.resume")}
                    </Button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </PanelBody>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent closeLabel={c("actions.close")}>
          <DialogHeader>
            <DialogTitle>{t("confirm.title")}</DialogTitle>
            <DialogDescription>{t("confirm.body")}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col-reverse sm:flex-row">
            <Button size="lg" variant="secondary" className="min-h-14 w-full sm:w-auto" onClick={() => setConfirm(false)}>
              <HugeiconsIcon icon={Cancel01Icon} size={20} aria-hidden="true" />
              {c("actions.cancel")}
            </Button>
            <Button
              size="lg"
              className="min-h-14 w-full sm:w-auto"
              onClick={() => {
                setConfirm(false);
                onChange("delivered");
              }}
            >
              <HugeiconsIcon icon={CheckmarkCircle02Icon} size={20} aria-hidden="true" />
              {t("confirm.yes")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
