import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Kbd({ className, ...rest }: ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn(
        "inline-flex min-w-5 items-center justify-center rounded-chip border border-line-strong border-b-2 bg-sunken px-1 font-sans text-2xs font-medium text-ink-2",
        className,
      )}
      {...rest}
    />
  );
}
