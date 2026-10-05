import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Right-aligned actions (wrap below the title on narrow screens). */
  actions?: ReactNode;
  className?: string;
}

/** Standard padded page head with the woven edge. AppShell content is full-bleed, so pages opt in to padding here. */
export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <div className={cn("border-b border-line bg-surface", className)}>
      <div aria-hidden="true" className="weave-rail" />
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 px-4 py-4 lg:px-6">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="break-words font-display text-xl font-semibold text-ink text-balance lg:text-2xl">{title}</h1>
          {description ? <p className="mt-1 max-w-prose break-words text-sm text-ink-2">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}
