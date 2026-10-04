"use client";

// SSR-safe wrapper: FlyToTarget.client.tsx imports Leaflet and is loaded in the browser only.
import dynamic from "next/dynamic";

export const FlyToTarget = dynamic(() => import("./FlyToTarget.client"), { ssr: false });
