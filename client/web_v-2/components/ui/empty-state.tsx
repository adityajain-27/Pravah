import type { ComponentProps, ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { InboxIcon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

export interface EmptyStateProps extends Omit<ComponentProps<"div">, "title"> {
  title: ReactNode;
  body?: ReactNode;
  /** Replaces the default icon. */
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ title, body, icon, action, className, ...rest }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center gap-2 px-4 py-8 text-center", className)} {...rest}>
      <span aria-hidden="true" className="text-ink-3">{icon ?? <HugeiconsIcon icon={InboxIcon} size={28} />}</span>
      <p className="break-words font-display text-base font-semibold text-ink">{title}</p>
      {body ? <p className="max-w-prose break-words text-sm text-ink-2">{body}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
