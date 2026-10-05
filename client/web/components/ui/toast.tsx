"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Cancel01Icon,
  InformationCircleIcon,
  CheckmarkCircle02Icon,
  Alert02Icon,
  AlertCircleIcon,
} from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

export type ToastTone = "info" | "success" | "warn" | "danger";

export interface ToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  action?: { label: string; onClick: () => void };
  /** ms, default 6000 */
  duration?: number;
}

type ToastItem = ToastInput & { id: string; tone: ToastTone };

interface ToastStore {
  toasts: ToastItem[];
  add: (t: ToastInput) => string;
  dismiss: (id: string) => void;
}

let counter = 0;

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  add: (t) => {
    const id = `toast-${++counter}`;
    set((s) => ({ toasts: [...s.toasts.slice(-4), { ...t, id, tone: t.tone ?? "info" }] }));
    return id;
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));

/** Fire from anywhere (event handlers, stores) — no hook needed. */
export function toast(input: ToastInput) {
  return useToastStore.getState().add(input);
}
toast.dismiss = (id: string) => useToastStore.getState().dismiss(id);

const TONES = {
  info: { icon: InformationCircleIcon, text: "text-sky-300", label: "Info" },
  success: { icon: CheckmarkCircle02Icon, text: "text-emerald-300", label: "Done" },
  warn: { icon: Alert02Icon, text: "text-amber-300", label: "Warning" },
  danger: { icon: AlertCircleIcon, text: "text-rose-300", label: "Error" },
} as const;

function ToastCard({ item }: { item: ToastItem }) {
  const dismiss = useToastStore((s) => s.dismiss);
  useEffect(() => {
    const timer = setTimeout(() => dismiss(item.id), item.duration ?? 6000);
    return () => clearTimeout(timer);
  }, [dismiss, item.id, item.duration]);

  const tone = TONES[item.tone];
  return (
    <div className="pointer-events-auto flex w-full max-w-sm gap-3 rounded-xl border border-white/10 bg-neutral-900/95 p-3 text-white shadow-xl backdrop-blur-xs animate-in fade-in-0 slide-in-from-bottom-2 duration-200">
      <HugeiconsIcon icon={tone.icon} size={18} aria-hidden className={cn("mt-0.5 shrink-0", tone.text)} />
      <div className="min-w-0 flex-1">
        <p className={cn("text-[10.5px] font-semibold uppercase tracking-wide", tone.text)}>{tone.label}</p>
        <p className="break-words text-[13px] font-medium">{item.title}</p>
        {item.description && <p className="mt-0.5 break-words text-[12.5px] text-white/55">{item.description}</p>}
        {item.action && (
          <button
            type="button"
            onClick={() => {
              item.action?.onClick();
              dismiss(item.id);
            }}
            className="mt-2 rounded-full border border-white/15 px-2.5 py-1 text-[12px] font-medium text-white/85 hover:bg-white/10"
          >
            {item.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => dismiss(item.id)}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-white/40 hover:bg-white/10 hover:text-white"
      >
        <HugeiconsIcon icon={Cancel01Icon} size={14} aria-hidden />
      </button>
    </div>
  );
}

/** Mount once (dashboard layout). */
export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  return (
    <div
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      aria-relevant="additions"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[3100] flex flex-col items-center gap-2 p-4 sm:items-end"
    >
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </div>
  );
}
