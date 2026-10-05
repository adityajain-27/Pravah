"use client";

// SSR-safe wrapper: HeatLayer.client.tsx imports Leaflet and is loaded in the browser only.
import dynamic from "next/dynamic";

export const HeatLayer = dynamic(() => import("./HeatLayer.client"), { ssr: false });
