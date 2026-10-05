"use client";

// SSR-safe entry point: the Leaflet implementation lives in MapCanvas.client.tsx
// and is only ever loaded in the browser. Import THIS file from pages.
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { MapCanvasProps } from "./types";

const Inner = dynamic(() => import("./MapCanvas.client"), {
  ssr: false,
  loading: () => <Skeleton aria-hidden="true" className="h-full min-h-64 w-full rounded-none" />,
});

export function MapCanvas({ className, ...rest }: MapCanvasProps) {
  return <Inner className={cn("min-h-64", className)} {...rest} />;
}

export type { MapCanvasProps };
