"use client";

import { useEffect } from "react";
import L from "leaflet";
import { useMap } from "react-leaflet";
import type { Bbox } from "@/lib/geo";
import { heatIndex, resolveHeatRamp } from "@/lib/map/colors";
import { HEAT_PANE, ensurePane } from "@/lib/map/panes";
import { useHeatCells } from "@/lib/map/useHeatCells";
import { useMapTheme } from "@/lib/map/useMapEnv";
import type { QueryStatus } from "@/lib/map/useBboxQuery";
import { lineCoords, type RiskHorizon, type RiskType } from "@/lib/types/api";

export interface HeatLayerProps {
  riskType: RiskType;
  horizon: RiskHorizon;
  /** Viewport box from MapCanvas onMoveEnd; null keeps the layer idle. */
  bbox: Bbox | null;
  /** Capped at 0.6 so roads underneath stay legible. */
  opacity?: number;
  onStatusChange?: (status: QueryStatus) => void;
}

export default function HeatLayer({ riskType, horizon, bbox, opacity = 0.5, onStatusChange }: HeatLayerProps) {
  const map = useMap();
  const theme = useMapTheme();
  const { data, status } = useHeatCells(bbox, riskType, horizon);
  const alpha = Math.min(0.6, Math.max(0.05, opacity));

  useEffect(() => {
    onStatusChange?.(status);
  }, [status, onStatusChange]);

  useEffect(() => {
    const pane = ensurePane(map, HEAT_PANE, 390);
    const renderer = L.canvas({ pane, padding: 0.4 });
    const ramp = resolveHeatRamp();
    const group = L.featureGroup();
    const cells = [...data].sort((a, b) => a.probability - b.probability);
    for (const cell of cells) {
      const path = lineCoords(cell.geom);
      if (!path) continue;
      L.polyline(path, {
        renderer,
        pane,
        interactive: false,
        color: ramp[heatIndex(cell.probability)],
        weight: 12,
        opacity: alpha,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(group);
    }
    group.addTo(map);
    return () => {
      group.remove();
      renderer.remove();
    };
  }, [map, data, theme, alpha]);

  return null;
}
