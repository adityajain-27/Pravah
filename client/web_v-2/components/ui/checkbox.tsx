"use client"

import * as React from "react"
import { Checkbox as CheckboxPrimitive } from "radix-ui"
import { HugeiconsIcon } from "@hugeicons/react"
import { Tick02Icon } from "@hugeicons/core-free-icons"

import { cn } from "@/lib/utils"
import { useFieldControl } from "@/components/ui/field"

function Checkbox({ className, ...rest }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  const props = useFieldControl(rest)
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        // 24px visual box; coarse pointers get a larger hit area via the ::after
        "peer relative inline-flex size-5 shrink-0 items-center justify-center rounded-chip border border-line-strong bg-surface text-on-ink",
        "after:absolute after:-inset-2 after:content-[''] pointer-coarse:size-6",
        "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
        "data-[state=checked]:border-ink data-[state=checked]:bg-ink data-[state=indeterminate]:border-ink data-[state=indeterminate]:bg-ink",
        "aria-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="relative flex items-center justify-center">
        {/* cross-stitch: tick with a brand thread beneath */}
        <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={3} aria-hidden="true" />
        <span aria-hidden="true" className="absolute inset-x-0 -bottom-[3px] h-px bg-brand" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
