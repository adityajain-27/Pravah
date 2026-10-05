"use client";

// SSR-safe wrapper: TruckMarker.client.tsx imports Leaflet and is loaded in the browser only.
import dynamic from "next/dynamic";

export const TruckMarker = dynamic(() => import("./TruckMarker.client"), { ssr: false });
