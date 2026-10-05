import type { ComponentProps, ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon, LockIcon, Clock01Icon, ServerStack01Icon, RouteIcon, Login01Icon, ArrowReloadHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

export type ErrorKind = "generic" | "forbidden" | "rate_limited" | "unavailable" | "no_safe_route" | "session_expired";

const ICONS = {
  generic: Alert02Icon,
  forbidden: LockIcon,
  rate_limited: Clock01Icon,
  unavailable: ServerStack01Icon,
  no_safe_route: RouteIcon,
  session_expired: Login01Icon,
} as const;

export interface ErrorStateProps extends Omit<ComponentProps<"div">, "title"> {
  kind?: ErrorKind;
  title: ReactNode;
  body?: ReactNode;
  /** When provided (and kind is retryable), a retry button is shown. */
  onRetry?: () => void;
  /** Localized retry button text; required for the button to render. */
  retryLabel?: string;
  action?: ReactNode;
}

export function ErrorState({ kind = "generic", title, body, onRetry, retryLabel, action, className, ...rest }: ErrorStateProps) {
  const retryable = kind !== "forbidden" && kind !== "session_expired" && kind !== "no_safe_route";
  return (
    <div
      role="alert"
      data-kind={kind}
      className={cn("flex flex-col items-center gap-2 px-4 py-8 text-center", className)}
      {...rest}
    >
      <span aria-hidden="true" className="text-ink-2"><HugeiconsIcon icon={ICONS[kind]} size={28} /></span>
      <p className="break-words font-display text-base font-semibold text-ink">{title}</p>
      {body ? <p className="max-w-prose break-words text-sm text-ink-2">{body}</p> : null}
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        {retryable && onRetry && retryLabel ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 py-1.5 text-sm font-medium text-ink hover:bg-sunken"
          >
            <HugeiconsIcon icon={ArrowReloadHorizontalIcon} size={14} aria-hidden="true" />
            {retryLabel}
          </button>
        ) : null}
        {action}
      </div>
    </div>
  );
}
