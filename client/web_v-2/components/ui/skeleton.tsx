import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Pass explicit size via className (e.g. "h-24 w-full" or "aspect-video w-full") so no layout shift occurs. */
export function Skeleton({ className, ...rest }: ComponentProps<"div">) {
  return <div aria-hidden="true" className={cn("skeleton-weft rounded-control", className)} {...rest} />;
}

export interface SkeletonTextProps extends ComponentProps<"div"> {
  lines?: number;
  /** Class applied to each line, e.g. "h-4". Must set a height. */
  lineClassName?: string;
}

export function SkeletonText({ lines = 3, lineClassName = "h-4", className, ...rest }: SkeletonTextProps) {
  return (
    <div aria-hidden="true" className={cn("flex flex-col gap-2", className)} {...rest}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn("w-full", i === lines - 1 && lines > 1 && "w-2/3", lineClassName)} />
      ))}
    </div>
  );
}
