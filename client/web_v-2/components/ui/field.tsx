"use client"

import * as React from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { AlertCircleIcon } from "@hugeicons/core-free-icons"

import { cn } from "@/lib/utils"
import { Label } from "@/components/ui/label"

type FieldContextValue = {
  id: string
  hintId?: string
  errorId?: string
  invalid: boolean
  required?: boolean
  disabled?: boolean
}

const FieldContext = React.createContext<FieldContextValue | null>(null)

/** Returns the Field wiring (or null outside a Field). */
function useField() {
  return React.useContext(FieldContext)
}

type ControlProps = {
  id?: string
  disabled?: boolean
  required?: boolean
  "aria-invalid"?: React.AriaAttributes["aria-invalid"]
  "aria-describedby"?: string
}

/** Merge Field wiring into a control's props. Explicit props win. */
function useFieldControl<T extends ControlProps>(props: T): T {
  const field = useField()
  if (!field) return props
  const describedBy =
    [props["aria-describedby"], field.hintId, field.invalid ? field.errorId : undefined]
      .filter(Boolean)
      .join(" ") || undefined
  return {
    ...props,
    id: props.id ?? field.id,
    disabled: props.disabled ?? field.disabled,
    required: props.required ?? field.required,
    "aria-invalid": props["aria-invalid"] ?? (field.invalid ? true : undefined),
    "aria-describedby": describedBy,
  }
}

type FieldProps = Omit<React.ComponentProps<"div">, "children"> & {
  label: React.ReactNode
  hint?: React.ReactNode
  error?: React.ReactNode
  required?: boolean
  disabled?: boolean
  /** Visible marker next to the label when required, e.g. "*". */
  requiredIndicator?: React.ReactNode
  /** "vertical" = label above; "horizontal" = control first, label beside (checkbox/switch). */
  orientation?: "vertical" | "horizontal"
  children: React.ReactNode
}

function Field({
  label,
  hint,
  error,
  required,
  disabled,
  requiredIndicator,
  orientation = "vertical",
  className,
  children,
  ...props
}: FieldProps) {
  const uid = React.useId()
  const id = `${uid}-control`
  const invalid = Boolean(error)
  const ctx: FieldContextValue = {
    id,
    hintId: hint ? `${uid}-hint` : undefined,
    errorId: invalid ? `${uid}-error` : undefined,
    invalid,
    required,
    disabled,
  }
  const labelEl = (
    <Label htmlFor={id}>
      <span>{label}</span>
      {required && requiredIndicator ? (
        <span aria-hidden="true" className="text-brand">
          {requiredIndicator}
        </span>
      ) : null}
    </Label>
  )
  return (
    <FieldContext.Provider value={ctx}>
      <div
        data-slot="field"
        data-disabled={disabled || undefined}
        data-invalid={invalid || undefined}
        className={cn("group flex min-w-0 flex-col gap-1.5", className)}
        {...props}
      >
        {orientation === "horizontal" ? (
          <div className="flex items-start gap-3">
            {children}
            <div className="flex min-w-0 flex-col gap-1 pt-0.5">{labelEl}</div>
          </div>
        ) : (
          <>
            {labelEl}
            {children}
          </>
        )}
        {hint ? (
          <p id={ctx.hintId} className="text-xs text-ink-3">
            {hint}
          </p>
        ) : null}
        {invalid ? (
          <p id={ctx.errorId} className="flex items-start gap-1.5 text-xs font-medium text-danger">
            <HugeiconsIcon icon={AlertCircleIcon} size={16} strokeWidth={2} aria-hidden="true" className="mt-px shrink-0" />
            <span className="min-w-0">{error}</span>
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  )
}

export { Field, useField, useFieldControl }
export type { FieldProps }
