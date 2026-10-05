import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const HEAT = ["bg-heat-0", "bg-heat-1", "bg-heat-2", "bg-heat-3", "bg-heat-4"] as const;

/** Maps 0..1 risk to a bg-heat-N class. */
export function heatClass(value0to1: number): string {
  const v = Number.isFinite(value0to1) ? Math.min(1, Math.max(0, value0to1)) : 0;
  return HEAT[Math.min(4, Math.floor(v * 5))];
}

export interface RiskScaleProps extends Omit<ComponentProps<"div">, "children"> {
  lowLabel: string;
  highLabel: string;
  /** Accessible name for the legend. */
  label?: string;
}

export function RiskScale({ lowLabel, highLabel, label, className, ...rest }: RiskScaleProps) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-col gap-1", className)} {...rest}>
      <div className="flex h-2.5 overflow-hidden rounded-chip border border-line">
        {HEAT.map((c) => (
          <span key={c} aria-hidden="true" className={cn("flex-1", c)} />
        ))}
      </div>
      <div className="flex justify-between gap-2 text-2xs text-ink-3">
        <span className="min-w-0 break-words">{lowLabel}</span>
        <span className="min-w-0 break-words text-end">{highLabel}</span>
      </div>
    </div>
  );
}
