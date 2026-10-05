"use client";

import type { ComponentProps } from "react";
import { Separator as SeparatorPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

export interface SeparatorProps extends ComponentProps<typeof SeparatorPrimitive.Root> {
  /** Render as the woven gamosa rail instead of a plain hairline. */
  woven?: boolean;
}

export function Separator({ orientation = "horizontal", decorative = true, woven, className, ...rest }: SeparatorProps) {
  return (
    <SeparatorPrimitive.Root
      orientation={orientation}
      decorative={decorative}
      className={cn(
        "shrink-0",
        woven
          ? orientation === "horizontal" ? "weave-rail w-full" : "weave-rail-v h-full"
          : orientation === "horizontal" ? "h-px w-full bg-line" : "h-full w-px bg-line",
        className,
      )}
      {...rest}
    />
  );
}
