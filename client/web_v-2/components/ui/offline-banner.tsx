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
const getSnapshot = () => navigator.onLine;
const getServerSnapshot = () => true;

export function useOnline() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export interface OfflineBannerProps extends Omit<ComponentProps<"div">, "children"> {
  message: string;
  /** Preformatted, localized "last synced ..." text. */
  lastSynced?: string;
}

export function OfflineBanner({ message, lastSynced, className, ...rest }: OfflineBannerProps) {
  const online = useOnline();
  if (online) return null;
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-line-strong bg-ink px-3 py-1.5 text-sm text-on-ink",
        className,
      )}
      {...rest}
    >
      <HugeiconsIcon icon={WifiDisconnected01Icon} size={16} aria-hidden="true" />
      <span className="min-w-0 break-words font-medium">{message}</span>
      {lastSynced ? <span className="min-w-0 break-words opacity-80">{lastSynced}</span> : null}
    </div>
  );
}
