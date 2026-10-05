import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Kbd({ className, ...rest }: ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn(
        "inline-flex min-w-5 items-center justify-center rounded border border-white/15 border-b-2 bg-white/5 px-1 font-mono text-[10px] font-medium text-white/60",
        className,
      )}
      {...rest}
    />
  );
}
