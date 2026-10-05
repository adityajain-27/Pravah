"use client";

// SSR-safe wrapper: DisruptionMarkers.client.tsx imports Leaflet and is loaded in the browser only.
import dynamic from "next/dynamic";

export const DisruptionMarkers = dynamic(() => import("./DisruptionMarkers.client"), { ssr: false });
