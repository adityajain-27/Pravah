import type { ComponentProps, ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowUp02Icon, ArrowDown02Icon, MinusSignIcon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";
import { Skeleton } from "./skeleton";

export function KpiTile({
  label,
  value,
  delta,
  deltaDirection = "flat",
  loading,
  className,
  ...rest
}: Omit<ComponentProps<"div">, "children"> & {
  label: ReactNode;
  value: ReactNode;
  /** e.g. "+4% vs last hour" — always shown with an arrow, never color alone. */
  delta?: ReactNode;
  deltaDirection?: "up" | "down" | "flat";
  loading?: boolean;
}) {
  const icon = deltaDirection === "up" ? ArrowUp02Icon : deltaDirection === "down" ? ArrowDown02Icon : MinusSignIcon;
  return (
    <div
      aria-busy={loading || undefined}
      className={cn("flex min-w-0 flex-col gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-3", className)}
      {...rest}
    >
      <div className="break-words text-[11px] font-medium uppercase tracking-wide text-white/45">{label}</div>
      {loading ? (
        <Skeleton className="h-8 w-20" />
      ) : (
        <div className="text-[26px] font-semibold tabular-nums leading-none text-white">{value}</div>
      )}
      {loading ? (
        <Skeleton className="h-3.5 w-16" />
      ) : delta ? (
        <div className="flex items-center gap-1 text-[11.5px] text-white/50">
          <HugeiconsIcon icon={icon} size={13} aria-hidden="true" />
          <span className="min-w-0 break-words tabular-nums">{delta}</span>
        </div>
      ) : null}
    </div>
  );
}
