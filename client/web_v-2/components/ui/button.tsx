"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"
import { HugeiconsIcon } from "@hugeicons/react"
import { Loading03Icon } from "@hugeicons/core-free-icons"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  [
    "relative inline-flex min-w-0 shrink-0 items-center justify-center gap-2 rounded-control font-ui font-medium",
    "whitespace-normal text-center select-none cursor-pointer",
    "transition-[background-color,border-color,color,transform] duration-(--dur-fast) ease-(--ease-out)",
    "outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
    "disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-progress",
    "[&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        // ink fill, brand-colored bottom selvedge
        primary:
          "border border-ink border-b-2 border-b-brand bg-ink text-on-ink hover:bg-ink-2 active:translate-y-px",
        secondary:
          "border border-line-strong bg-surface text-ink hover:border-ink hover:bg-sunken active:translate-y-px",
        ghost: "border border-transparent bg-transparent text-ink hover:bg-sunken",
        danger:
          "border border-danger border-b-2 bg-danger text-on-ink hover:brightness-110 active:translate-y-px dark:text-paper",
        link: "min-h-0 border-0 bg-transparent p-0 text-ink underline decoration-brand decoration-2 underline-offset-4 hover:decoration-gold",
      },
      size: {
        sm: "min-h-8 px-3 py-1 text-sm pointer-coarse:min-h-11",
        md: "min-h-10 px-4 py-2 text-sm pointer-coarse:min-h-11",
        lg: "min-h-12 px-5 py-2.5 text-base pointer-coarse:min-h-12",
      },
      iconOnly: { true: "px-0", false: "" },
    },
    compoundVariants: [
      { iconOnly: true, size: "sm", class: "min-w-8 pointer-coarse:min-w-11" },
      { iconOnly: true, size: "md", class: "min-w-10 pointer-coarse:min-w-11" },
      { iconOnly: true, size: "lg", class: "min-w-12" },
      { variant: "link", class: "min-h-0 min-w-0 px-0 py-0 pointer-coarse:min-h-0" },
    ],
    defaultVariants: { variant: "primary", size: "md", iconOnly: false },
  }
)

type ButtonBaseProps = Omit<React.ComponentProps<"button">, "children"> &
  Pick<VariantProps<typeof buttonVariants>, "variant" | "size"> & {
    asChild?: boolean
    loading?: boolean
    children?: React.ReactNode
  }

type ButtonProps =
  | (ButtonBaseProps & { iconOnly?: false; children: React.ReactNode })
  // icon-only buttons must carry an accessible name
  | (ButtonBaseProps & { iconOnly: true; "aria-label": string })

function Button({ className, variant, size, iconOnly, asChild = false, loading = false, disabled, children, type, ...props }: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size, iconOnly: Boolean(iconOnly) }), className)

  if (asChild) {
    return (
      <Slot.Root data-slot="button" className={classes} aria-busy={loading || undefined} aria-disabled={disabled || loading || undefined} {...props}>
        {children}
      </Slot.Root>
    )
  }

  return (
    <button
      data-slot="button"
      type={type ?? "button"}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <HugeiconsIcon icon={Loading03Icon} size={18} strokeWidth={2} aria-hidden="true" className="animate-spin" />
      ) : null}
      {children}
    </button>
  )
}

export { Button, buttonVariants }
export type { ButtonProps }
