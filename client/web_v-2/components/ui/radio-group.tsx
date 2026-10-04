"use client"

import * as React from "react"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { useFieldControl } from "@/components/ui/field"

function RadioGroup({ className, ...rest }: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  const props = useFieldControl(rest)
  return <RadioGroupPrimitive.Root data-slot="radio-group" className={cn("grid gap-2", className)} {...props} />
}

function RadioGroupItem({ className, ...props }: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-item"
      className={cn(
        "peer relative inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface",
        "after:absolute after:-inset-2 after:rounded-full after:content-[''] pointer-coarse:size-6",
        "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
        "data-[state=checked]:border-ink aria-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator className="relative flex items-center justify-center">
        {/* stitch mark: solid ink dot crossed by a brand thread */}
        <span aria-hidden="true" className="size-2.5 rounded-full bg-ink" />
        <span aria-hidden="true" className="absolute h-px w-4 rotate-45 bg-brand" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  )
}

export { RadioGroup, RadioGroupItem }
