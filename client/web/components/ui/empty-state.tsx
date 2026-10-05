import type { ComponentProps, ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { InboxIcon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

export function EmptyState({
  title,
  body,
  icon,
  action,
  className,
  ...rest
}: Omit<ComponentProps<"div">, "title"> & {
  title: ReactNode;
  body?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-2 px-4 py-10 text-center", className)} {...rest}>
      <span aria-hidden="true" className="text-white/30">
        {icon ?? <HugeiconsIcon icon={InboxIcon} size={28} />}
      </span>
      <p className="break-words text-[14px] font-semibold text-white/90">{title}</p>
      {body ? <p className="max-w-prose break-words text-[12.5px] text-white/50">{body}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
