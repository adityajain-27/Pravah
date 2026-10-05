"use client";

// SSR-safe wrapper: RerouteOverlay.client.tsx imports Leaflet and is loaded in the browser only.
import dynamic from "next/dynamic";

export const RerouteOverlay = dynamic(() => import("./RerouteOverlay.client"), { ssr: false });
