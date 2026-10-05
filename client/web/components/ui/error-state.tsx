import type { ComponentProps, ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  LockIcon,
  Clock01Icon,
  ServerStack01Icon,
  RouteIcon,
  Login01Icon,
  ArrowReloadHorizontalIcon,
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

export function ErrorState({
  kind = "generic",
  title,
  body,
  onRetry,
  action,
  className,
  ...rest
}: Omit<ComponentProps<"div">, "title"> & {
  kind?: ErrorKind;
  title: ReactNode;
  body?: ReactNode;
  /** Retry button only shows for kinds where retrying can help. */
  onRetry?: () => void;
  action?: ReactNode;
}) {
  const retryable = kind !== "forbidden" && kind !== "session_expired" && kind !== "no_safe_route";
  return (
    <div
      role="alert"
      data-kind={kind}
      className={cn("flex flex-col items-center gap-2 px-4 py-10 text-center", className)}
      {...rest}
    >
      <span aria-hidden="true" className="text-amber-300/80">
        <HugeiconsIcon icon={ICONS[kind]} size={28} />
      </span>
      <p className="break-words text-[14px] font-semibold text-white/90">{title}</p>
      {body ? <p className="max-w-prose break-words text-[12.5px] text-white/50">{body}</p> : null}
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        {retryable && onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[12px] font-medium text-white/80 hover:bg-white/10 hover:text-white"
          >
            <HugeiconsIcon icon={ArrowReloadHorizontalIcon} size={13} aria-hidden="true" />
            Retry
          </button>
        ) : null}
        {action}
      </div>
    </div>
  );
}
