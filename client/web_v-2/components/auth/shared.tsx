"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { AlertCircleIcon, ViewIcon, ViewOffIcon } from "@hugeicons/core-free-icons";
import { Input, type InputProps } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

/** Always mounted so screen readers announce the text when it appears. */
export function FormAlert({ message }: { message: string | null }) {
  return (
    <div role="alert" className="min-w-0">
      {message ? (
        <p className="flex items-start gap-2 rounded-control border border-danger border-s-4 bg-sunken px-3 py-2 text-sm text-ink">
          <HugeiconsIcon icon={AlertCircleIcon} size={18} strokeWidth={2} aria-hidden="true" className="mt-0.5 shrink-0 text-danger" />
          <span className="min-w-0">{message}</span>
        </p>
      ) : null}
    </div>
  );
}

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};
export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

export function OfflineNote() {
  const t = useT("auth");
  const online = useOnline();
  return (
    <div role="status" className="min-w-0">
      {online ? null : <p className="rounded-control border border-dashed border-line-strong px-3 py-2 text-sm text-ink-2">{t("errors.offline")}</p>}
    </div>
  );
}

export function PasswordInput({ showLabel, hideLabel, ...props }: Omit<InputProps, "type"> & { showLabel: string; hideLabel: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={shown ? "text" : "password"} className="pe-12" autoCapitalize="none" spellCheck={false} />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        iconOnly
        aria-label={shown ? hideLabel : showLabel}
        aria-pressed={shown}
        onClick={() => setShown((s) => !s)}
        className="absolute end-0.5 top-1/2 -translate-y-1/2"
      >
        <HugeiconsIcon icon={shown ? ViewOffIcon : ViewIcon} size={18} strokeWidth={2} aria-hidden="true" />
      </Button>
    </div>
  );
}

/** Focus the element marked data-autofocus whenever `key` changes (not on first mount). */
export function useStepFocus(key: string): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const id = requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus());
    return () => cancelAnimationFrame(id);
  }, [key]);
  return ref;
}

export function focusFirstInvalid(root: RefObject<HTMLElement | null>) {
  requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}

export function useCountdown(): [number, (seconds: number) => void] {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  const start = useCallback((s: number) => setLeft(s), []);
  return [left, start];
}

export const RESEND_SECONDS = 30;
