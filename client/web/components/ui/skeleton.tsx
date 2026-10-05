import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Pass an explicit size via className (e.g. "h-24 w-full") so loading doesn't shift the layout. */
export function Skeleton({ className, ...rest }: ComponentProps<"div">) {
  return <div aria-hidden="true" className={cn("skeleton-shimmer rounded-md", className)} {...rest} />;
}

export function SkeletonText({
  lines = 3,
  lineClassName = "h-3.5",
  className,
  ...rest
}: ComponentProps<"div"> & { lines?: number; lineClassName?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex flex-col gap-2", className)} {...rest}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn("w-full", i === lines - 1 && lines > 1 && "w-2/3", lineClassName)} />
      ))}
    </div>
  );
}
