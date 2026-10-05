"use client";

import { useSyncExternalStore, type ComponentProps } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { WifiDisconnected01Icon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

export function OfflineBanner({
  message = "You're offline — showing the last data we received.",
  className,
  ...rest
}: Omit<ComponentProps<"div">, "children"> & { message?: string }) {
  const online = useOnline();
  if (online) return null;
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/15 px-6 py-1.5 text-[12.5px] font-medium text-amber-200",
        className,
      )}
      {...rest}
    >
      <HugeiconsIcon icon={WifiDisconnected01Icon} size={15} aria-hidden="true" />
      <span className="min-w-0 break-words">{message}</span>
    </div>
  );
}
