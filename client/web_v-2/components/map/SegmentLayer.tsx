"use client";

// SSR-safe wrapper: SegmentLayer.client.tsx imports Leaflet and is loaded in the browser only.
import dynamic from "next/dynamic";

export const SegmentLayer = dynamic(() => import("./SegmentLayer.client"), { ssr: false });
