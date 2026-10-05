"use client"

import * as React from "react"
import { Switch as SwitchPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { useFieldControl } from "@/components/ui/field"

function Switch({ className, ...rest }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  const props = useFieldControl(rest)
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer relative inline-flex h-6 w-11 shrink-0 items-center rounded-control border border-line-strong bg-sunken p-0.5",
        "after:absolute after:-inset-2 after:content-[''] pointer-coarse:h-7 pointer-coarse:w-12",
        "transition-colors duration-(--dur-fast)",
        "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
        "data-[state=checked]:border-ink data-[state=checked]:bg-ink disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "pointer-events-none block h-full aspect-square rounded-chip border-b-2 border-b-brand bg-ink transition-transform duration-(--dur-base) ease-(--ease-out)",
          "data-[state=checked]:translate-x-5 data-[state=checked]:bg-on-ink pointer-coarse:data-[state=checked]:translate-x-5"
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
