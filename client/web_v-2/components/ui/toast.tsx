"use client"

import * as React from "react"
import { create } from "zustand"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Cancel01Icon,
  InformationCircleIcon,
  CheckmarkCircle02Icon,
  Alert02Icon,
  AlertCircleIcon,
} from "@hugeicons/core-free-icons"
import { cn } from "@/lib/utils"

export type ToastTone = "info" | "success" | "warn" | "danger"

export type ToastAction = { label: string; onClick: () => void }

export type ToastInput = {
  title: string
  description?: string
  tone?: ToastTone
  action?: ToastAction
  /** ms; default 6000 */
  duration?: number
  /** Visible text naming the tone (e.g. "Warning"), localised by caller; shown beside the icon. */
  toneLabel: string
}

type ToastItem = ToastInput & { id: string; tone: ToastTone }

type ToastStore = {
  toasts: ToastItem[]
  add: (t: ToastInput) => string
  dismiss: (id: string) => void
}

let counter = 0

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  add: (t) => {
    const id = `toast-${++counter}`
    set((s) => ({ toasts: [...s.toasts.slice(-4), { ...t, id, tone: t.tone ?? "info" }] }))
    return id
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}))

export function toast(input: ToastInput) {
  return useToastStore.getState().add(input)
}
toast.dismiss = (id: string) => useToastStore.getState().dismiss(id)

const toneMap = {
  info: { icon: InformationCircleIcon, text: "text-info" },
  success: { icon: CheckmarkCircle02Icon, text: "text-sev-open-fg" },
  warn: { icon: Alert02Icon, text: "text-warn" },
  danger: { icon: AlertCircleIcon, text: "text-danger" },
} as const

function ToastCard({ item, dismissLabel }: { item: ToastItem; dismissLabel: string }) {
  const dismiss = useToastStore((s) => s.dismiss)
  const [paused, setPaused] = React.useState(false)
  const remaining = React.useRef(item.duration ?? 6000)
  const startedAt = React.useRef(0)

  React.useEffect(() => {
    if (paused) return
    startedAt.current = Date.now()
    const timer = setTimeout(() => dismiss(item.id), remaining.current)
    return () => {
      clearTimeout(timer)
      remaining.current = Math.max(1000, remaining.current - (Date.now() - startedAt.current))
    }
  }, [paused, dismiss, item.id])

  const t = toneMap[item.tone]
  const onBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false)
  }

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={onBlur}
      className="pointer-events-auto flex w-full max-w-sm overflow-hidden rounded-panel border border-line bg-surface font-ui text-ink shadow-pop animate-in fade-in-0 slide-in-from-bottom-2 duration-200 ease-[var(--ease-out)]"
    >
      <div aria-hidden className="weave-rail-v shrink-0" />
      <div className="flex min-w-0 flex-1 gap-3 p-3">
        <HugeiconsIcon icon={t.icon} size={20} aria-hidden className={cn("mt-0.5 shrink-0", t.text)} />
        <div className="min-w-0 flex-1">
          <p className={cn("text-2xs font-semibold", t.text)}>{item.toneLabel}</p>
          <p className="text-sm font-medium wrap-break-word">{item.title}</p>
          {item.description && <p className="mt-0.5 text-sm text-ink-2 wrap-break-word">{item.description}</p>}
          {item.action && (
            <button
              type="button"
              onClick={() => {
                item.action?.onClick()
                dismiss(item.id)
              }}
              className="mt-2 rounded-control border border-line-strong px-2.5 py-1 text-sm font-medium text-ink hover:bg-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {item.action.label}
            </button>
          )}
        </div>
        <button
          type="button"
          aria-label={dismissLabel}
          onClick={() => dismiss(item.id)}
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-control text-ink-2 hover:bg-sunken hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <HugeiconsIcon icon={Cancel01Icon} size={16} aria-hidden />
        </button>
      </div>
    </div>
  )
}

type ToasterProps = {
  /** Accessible label for each toast's dismiss button. */
  dismissLabel: string
  /** Accessible name of the notifications region. */
  regionLabel?: string
}

export function Toaster({ dismissLabel, regionLabel }: ToasterProps) {
  const toasts = useToastStore((s) => s.toasts)
  return (
    <div
      role="region"
      aria-label={regionLabel}
      aria-live="polite"
      aria-relevant="additions"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:items-end"
    >
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} dismissLabel={dismissLabel} />
      ))}
    </div>
  )
}
