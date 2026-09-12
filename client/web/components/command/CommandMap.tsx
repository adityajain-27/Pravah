"use client";

import dynamic from "next/dynamic";
import { IconMapPin } from "@/components/marketing/icons";

// Leaflet touches `window` at import time, so it must never be
// server-rendered.
const CommandMapView = dynamic(
  () => import("@/components/command/CommandMapView").then((m) => m.CommandMapView),
  {
    ssr: false,
    loading: () => (
      <div className="glass-panel-light flex h-full w-full items-center justify-center rounded-2xl text-[12px] text-neutral-400">
        <IconMapPin className="mr-1.5 h-3.5 w-3.5" /> Loading live map…
      </div>
    ),
  }
);

export function CommandMap() {
  return <CommandMapView />;
}
