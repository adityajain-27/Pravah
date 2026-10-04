"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { useFieldControl } from "@/components/ui/field"
import { controlVariants } from "@/components/ui/input"

type TextareaProps = React.ComponentProps<"textarea">

function Textarea({ className, ...rest }: TextareaProps) {
  const props = useFieldControl(rest)
  return (
    <textarea
      data-slot="textarea"
      className={cn(controlVariants({ size: "md" }), "min-h-20 resize-y leading-normal", className)}
      {...props}
    />
  )
}

export { Textarea }
export type { TextareaProps }
