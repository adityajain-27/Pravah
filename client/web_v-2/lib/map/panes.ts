import type { Map as LeafletMap } from "leaflet";

/** Create (once) a named pane with a fixed z-index. Overlay pane is 400, markers 600. */
export function ensurePane(map: LeafletMap, name: string, zIndex: number): string {
  const pane = map.getPane(name) ?? map.createPane(name);
  pane.style.zIndex = String(zIndex);
  return name;
}

export const HEAT_PANE = "pravah-heat"; // under roads so they stay legible
export const SEGMENT_PANE = "pravah-segments";
export const ROUTE_PANE = "pravah-routes";
