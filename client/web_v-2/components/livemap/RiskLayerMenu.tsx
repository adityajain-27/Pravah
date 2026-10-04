"use client";

import { useId } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Layers01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/i18n";
import type { RiskHorizon, RiskType } from "@/lib/types/api";
import type { QueryStatus } from "@/lib/map/useBboxQuery";

export interface RiskLayerState {
  on: boolean;
  riskType: RiskType;
  horizon: RiskHorizon;
}

const TYPES: RiskType[] = ["landslide", "flood", "congestion"];
const HORIZONS: RiskHorizon[] = ["24h", "72h"];

export function RiskLayerMenu({
  value,
  onChange,
  status,
}: {
  value: RiskLayerState;
  onChange: (v: RiskLayerState) => void;
  status: QueryStatus;
}) {
  const t = useT("livemap");
  const uid = useId();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="secondary" size="md" iconOnly aria-label={t("layers.button")} aria-pressed={value.on} className="shadow-float">
          <HugeiconsIcon icon={Layers01Icon} size={18} strokeWidth={2} aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex flex-col gap-4">
        <p className="font-display text-base font-semibold">{t("layers.title")}</p>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor={`${uid}-on`}>{t("layers.show")}</Label>
          <Switch id={`${uid}-on`} checked={value.on} onCheckedChange={(on) => onChange({ ...value, on })} />
        </div>
        <fieldset disabled={!value.on} className="flex flex-col gap-2 disabled:opacity-60">
          <legend className="mb-1 text-sm font-medium">{t("layers.type")}</legend>
          <RadioGroup value={value.riskType} onValueChange={(v) => onChange({ ...value, riskType: v as RiskType })} disabled={!value.on}>
            {TYPES.map((r) => (
              <div key={r} className="flex items-center gap-2">
                <RadioGroupItem value={r} id={`${uid}-t-${r}`} />
                <Label htmlFor={`${uid}-t-${r}`}>{t(`layers.${r}`)}</Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>
        <fieldset disabled={!value.on} className="flex flex-col gap-2 disabled:opacity-60">
          <legend className="mb-1 text-sm font-medium">{t("layers.horizon")}</legend>
          <RadioGroup value={value.horizon} onValueChange={(v) => onChange({ ...value, horizon: v as RiskHorizon })} disabled={!value.on}>
            {HORIZONS.map((h) => (
              <div key={h} className="flex items-center gap-2">
                <RadioGroupItem value={h} id={`${uid}-h-${h}`} />
                <Label htmlFor={`${uid}-h-${h}`}>{t(h === "24h" ? "layers.h24" : "layers.h72")}</Label>
              </div>
            ))}
          </RadioGroup>
        </fieldset>
        <p role="status" className="min-h-5 text-xs text-ink-2">
          {value.on && status === "loading" ? t("layers.loading") : value.on && status === "error" ? t("layers.error") : ""}
        </p>
      </PopoverContent>
    </Popover>
  );
}
