import type { ComponentProps, ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUp02Icon, ArrowDown02Icon, MinusSignIcon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";
import { Skeleton } from "./skeleton";

export interface KpiTileProps extends ComponentProps<"div"> {
  label: ReactNode;
  value: ReactNode;
  /** Localized delta text, e.g. "+4% vs last hour". Shown with an arrow, never color alone. */
  delta?: ReactNode;
  deltaDirection?: "up" | "down" | "flat";
  loading?: boolean;
}

export function KpiTile({ label, value, delta, deltaDirection = "flat", loading, className, ...rest }: KpiTileProps) {
  const icon = deltaDirection === "up" ? ArrowUp02Icon : deltaDirection === "down" ? ArrowDown02Icon : MinusSignIcon;
  return (
    <div
      aria-busy={loading || undefined}
      className={cn("flex min-w-0 flex-col gap-1 rounded-panel border border-line bg-surface p-3", className)}
      {...rest}
    >
      <div className="break-words text-xs font-medium text-ink-2">{label}</div>
      {loading ? (
        <Skeleton className="h-9 w-24" />
      ) : (
        <div className="font-display text-3xl font-semibold tabular-nums text-ink">{value}</div>
      )}
      {loading ? (
        <Skeleton className="h-4 w-20" />
      ) : delta ? (
        <div className="flex items-center gap-1 text-xs text-ink-2">
          <HugeiconsIcon icon={icon} size={14} aria-hidden="true" />
          <span className="min-w-0 break-words tabular-nums">{delta}</span>
        </div>
      ) : null}
    </div>
  );
}
