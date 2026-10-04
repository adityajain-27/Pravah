"use client"

import * as React from "react"
import { Dialog as SheetPrimitive } from "radix-ui"
import { cva, type VariantProps } from "class-variance-authority"
import { HugeiconsIcon } from "@hugeicons/react"
import { Cancel01Icon } from "@hugeicons/core-free-icons"
import { cn } from "@/lib/utils"

const SheetModalContext = React.createContext(true)

/** Pass `modal={false}` for a drawer that leaves the page behind it interactive (no dim, focus trap or scroll lock). */
function Sheet({ modal = true, ...props }: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return (
    <SheetModalContext.Provider value={modal}>
      <SheetPrimitive.Root modal={modal} {...props} />
    </SheetModalContext.Provider>
  )
}
const SheetTrigger = SheetPrimitive.Trigger
const SheetClose = SheetPrimitive.Close
const SheetPortal = SheetPrimitive.Portal

function SheetOverlay({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      className={cn(
        "fixed inset-0 z-50 bg-ink/40 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 duration-200 ease-[var(--ease-out)]",
        className
      )}
      {...props}
    />
  )
}

const sheetVariants = cva(
  "fixed z-50 flex overflow-hidden border-line bg-surface font-ui text-ink shadow-pop data-[state=open]:animate-in data-[state=closed]:animate-out duration-200 ease-[var(--ease-out)]",
  {
    variants: {
      side: {
        right:
          "inset-y-0 right-0 h-dvh w-[calc(100vw-2rem)] max-w-md flex-row border-l data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right",
        left:
          "inset-y-0 left-0 h-dvh w-[calc(100vw-2rem)] max-w-md flex-row-reverse border-r data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left",
        bottom:
          "inset-x-0 bottom-0 max-h-[85dvh] w-full flex-col rounded-t-sheet border-t data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom",
      },
    },
    defaultVariants: { side: "right" },
  }
)

type SheetContentProps = React.ComponentProps<typeof SheetPrimitive.Content> &
  VariantProps<typeof sheetVariants> & {
    /** Accessible label for the close button (required, localised by caller). */
    closeLabel: string
    hideClose?: boolean
  }

function SheetContent({ className, children, side = "right", closeLabel, hideClose, onInteractOutside, ...props }: SheetContentProps) {
  const modal = React.useContext(SheetModalContext)
  return (
    <SheetPortal>
      {modal && <SheetOverlay />}
      <SheetPrimitive.Content
        className={cn(sheetVariants({ side }), className)}
        onInteractOutside={(e) => {
          onInteractOutside?.(e)
          if (!modal) e.preventDefault()
        }}
        {...props}
      >
        {side === "bottom" ? (
          <div aria-hidden className="weave-rail w-full shrink-0" />
        ) : (
          <div aria-hidden className="weave-rail-v h-full shrink-0" />
        )}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
          {side === "bottom" && (
            <div aria-hidden className="mx-auto -mt-2 h-1 w-10 shrink-0 rounded-full bg-line-strong" />
          )}
          {children}
        </div>
        {!hideClose && (
          <SheetPrimitive.Close
            aria-label={closeLabel}
            className="absolute right-3 top-4 inline-flex size-8 items-center justify-center rounded-control text-ink-2 hover:bg-sunken hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <HugeiconsIcon icon={Cancel01Icon} size={18} aria-hidden />
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1.5 pe-8", className)} {...props} />
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mt-auto flex flex-wrap justify-end gap-2", className)} {...props} />
}

function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      className={cn("font-display text-lg font-semibold text-ink text-balance", className)}
      {...props}
    />
  )
}

function SheetDescription({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return <SheetPrimitive.Description className={cn("text-sm text-ink-2", className)} {...props} />
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetPortal,
  SheetOverlay,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
  sheetVariants,
}
