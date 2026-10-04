import type { ReactNode } from "react";
import type { Bbox } from "@/lib/geo";

export interface MapCanvasProps {
  /** Leaflet order [lat, lng]. Defaults to the North East. */
  center?: [number, number];
  zoom?: number;
  /** Fires on every moveend (and once on mount). Debounce lives in the data hooks. */
  onMoveEnd?: (bbox: Bbox, zoom: number) => void;
  /** Fires on a plain map click/tap with the clicked coordinates. */
  onMapClick?: (p: { lat: number; lon: number }) => void;
  className?: string;
  /** Rendered in the controls stack under zoom/locate (e.g. a layer toggle menu). */
  layerMenu?: ReactNode;
  /** Layers (SegmentLayer, HeatLayer, ...) rendered inside the map context. */
  children?: ReactNode;
}

export const DEFAULT_CENTER: [number, number] = [26.2, 92.9];
export const DEFAULT_ZOOM = 7;
