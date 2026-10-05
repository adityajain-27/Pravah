"use client";

// SSR-safe wrappers: MapParts.client.tsx imports Leaflet and is loaded in the browser only.
import dynamic from "next/dynamic";

export const ClickToPick = dynamic(() => import("./MapParts.client").then((m) => m.ClickToPick), { ssr: false });
export const PointPin = dynamic(() => import("./MapParts.client").then((m) => m.PointPin), { ssr: false });
export const FitPath = dynamic(() => import("./MapParts.client").then((m) => m.FitPath), { ssr: false });
export const AltLines = dynamic(() => import("./MapParts.client").then((m) => m.AltLines), { ssr: false });
export const FlaggedLines = dynamic(() => import("./MapParts.client").then((m) => m.FlaggedLines), { ssr: false });
export const TrailLine = dynamic(() => import("./MapParts.client").then((m) => m.TrailLine), { ssr: false });
export type { AltLine, FlaggedLine } from "./MapParts.client";
