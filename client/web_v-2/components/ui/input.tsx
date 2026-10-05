"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { useFieldControl } from "@/components/ui/field"

/** Shared control chrome, reused by Textarea and Select trigger. */
const controlVariants = cva(
  [
    "w-full min-w-0 rounded-control border border-line-strong bg-surface text-ink font-ui",
    "placeholder:text-ink-3 transition-[border-color,box-shadow] duration-(--dur-fast)",
    "outline-none focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
    "disabled:cursor-not-allowed disabled:bg-sunken disabled:opacity-60",
    "aria-invalid:border-danger aria-invalid:border-l-4",
    "file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-ink",
  ],
  {
    variants: {
      size: {
        sm: "min-h-8 px-2.5 py-1 text-sm pointer-coarse:min-h-11",
        md: "min-h-10 px-3 py-2 text-sm pointer-coarse:min-h-11",
        lg: "min-h-12 px-3.5 py-2.5 text-base pointer-coarse:min-h-12",
      },
    },
    defaultVariants: { size: "md" },
  }
)

type InputProps = Omit<React.ComponentProps<"input">, "size"> & VariantProps<typeof controlVariants>

function Input({ className, size, type = "text", ...rest }: InputProps) {
  const props = useFieldControl(rest)
  return <input type={type} data-slot="input" className={cn(controlVariants({ size }), className)} {...props} />
}

export { Input, controlVariants }
export type { InputProps }
