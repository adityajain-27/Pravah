"use client";

import { useId } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Layers01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RiskScale } from "@/components/ui/risk-scale";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/lib/i18n";
import type { RiskHorizon, RiskType } from "@/lib/types/api";
import { HORIZONS, RISK_TYPES, type LayerState } from "./layers";

type Toggle = "segments" | "heat" | "trucks" | "disruptions";

export function LayerMenu({ layers, onChange }: { layers: LayerState; onChange: (patch: Partial<LayerState>) => void }) {
  const t = useT("command");
  const tm = useT("map");
  const uid = useId();

  const row = (key: Toggle) => (
    <div className="flex min-h-10 items-center justify-between gap-3">
      <Label htmlFor={`${uid}-${key}`} className="min-w-0 flex-1 break-words">
        {t(`canvas.layers.${key}`)}
      </Label>
      <Switch id={`${uid}-${key}`} checked={layers[key]} onCheckedChange={(v) => onChange({ [key]: v })} />
    </div>
  );

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="secondary" size="md" iconOnly aria-label={tm("controls.layers")}>
          <HugeiconsIcon icon={Layers01Icon} size={18} strokeWidth={2} aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="z-[1100] flex w-72 flex-col gap-1">
        <p className="font-display text-sm font-semibold">{t("canvas.layers.title")}</p>
        {row("segments")}
        {row("disruptions")}
        {row("trucks")}
        {row("heat")}
        {layers.heat ? (
          <div className="flex flex-col gap-3 border-t border-line pt-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${uid}-risk`}>{t("canvas.layers.riskType")}</Label>
              <Select value={layers.riskType} onValueChange={(v) => onChange({ riskType: v as RiskType })}>
                <SelectTrigger id={`${uid}-risk`} size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[1200]">
                  {RISK_TYPES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {t(`canvas.layers.risk.${r}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${uid}-horizon`}>{t("canvas.layers.horizon")}</Label>
              <Select value={layers.horizon} onValueChange={(v) => onChange({ horizon: v as RiskHorizon })}>
                <SelectTrigger id={`${uid}-horizon`} size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="z-[1200]">
                  {HORIZONS.map((h) => (
                    <SelectItem key={h} value={h}>
                      {t(`canvas.layers.horizonOption.${h}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <RiskScale label={tm("legend.riskLabel")} lowLabel={tm("legend.riskLow")} highLabel={tm("legend.riskHigh")} />
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
