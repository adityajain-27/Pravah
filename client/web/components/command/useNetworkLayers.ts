"use client";

// Bbox-driven loader for the map's own data layers (road network + risk
// heatmap). Both endpoints take a bounding box and are capped server-side
// (LIMIT 5000 each, with geometry simplification below zoom 13), so the
// contract is: only ask for what's on screen, and only re-ask when the view
// has actually moved meaningfully.

import { useCallback, useEffect, useRef, useState } from "react";
import { useMap, useMapEvents } from "react-leaflet";
import type { LatLngBounds } from "leaflet";
import { fetchRiskHeatmap, fetchRoadSegments, type Bbox } from "@/lib/api/network";
import type { RiskHeatmapCell, RiskHorizon, RiskType, RoadSegment } from "@/lib/types/api";

// Pad the requested box slightly beyond the viewport so a small drag doesn't
// immediately reveal unpainted edges.
const PAD = 0.3;

function boundsToBbox(b: LatLngBounds): Bbox {
  const latPad = (b.getNorth() - b.getSouth()) * PAD;
  const lonPad = (b.getEast() - b.getWest()) * PAD;
  return {
    minLon: b.getWest() - lonPad,
    minLat: b.getSouth() - latPad,
    maxLon: b.getEast() + lonPad,
    maxLat: b.getNorth() + latPad,
  };
}

// Geometry is simplified below this zoom, so crossing it needs fresh data.
const DETAIL_ZOOM = 13;

/**
 * Refetch only when what's on screen is no longer covered by what we already
 * have. Panning inside the padded box, or zooming in/out a little, reuses the
 * data on hand: refetching (and repainting thousands of lines) on every wheel
 * tick is what made the map stutter.
 */
function needsFetch(
  last: Bbox | null,
  view: Bbox,
  zoom: number,
  lastZoom: number | null,
  wasTruncated: boolean,
): boolean {
  if (!last || lastZoom == null) return true;
  const covered =
    view.minLon >= last.minLon && view.minLat >= last.minLat && view.maxLon <= last.maxLon && view.maxLat <= last.maxLat;
  if (!covered) return true;
  if (zoom >= DETAIL_ZOOM !== lastZoom >= DETAIL_ZOOM) return true;
  // The server capped the last answer: zooming well in shrinks the box, so a
  // new request now returns the detail that was cut off.
  if (wasTruncated && zoom >= lastZoom + 1.5) return true;
  return false;
}

type Options = { roadsEnabled: boolean; riskEnabled: boolean; riskHorizon?: RiskHorizon; riskType?: RiskType };

export function useNetworkLayers({ roadsEnabled, riskEnabled, riskHorizon = "24h", riskType }: Options) {
  const map = useMap();
  const [segments, setSegments] = useState<RoadSegment[]>([]);
  const [risk, setRisk] = useState<RiskHeatmapCell[]>([]);
  const [loading, setLoading] = useState(false);
  const [truncated, setTruncated] = useState(false);

  const lastBbox = useRef<Bbox | null>(null);
  const lastZoom = useRef<number | null>(null);
  const wasTruncated = useRef(false);
  // Guards against a slow response for an old viewport overwriting a newer
  // one — the user pans faster than the network answers.
  const requestSeq = useRef(0);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(
    async (force = false) => {
      if (!roadsEnabled && !riskEnabled) {
        setSegments([]);
        setRisk([]);
        setTruncated(false);
        return;
      }

      const zoom = map.getZoom();
      const b = map.getBounds();
      const view: Bbox = { minLon: b.getWest(), minLat: b.getSouth(), maxLon: b.getEast(), maxLat: b.getNorth() };
      if (!force && !needsFetch(lastBbox.current, view, zoom, lastZoom.current, wasTruncated.current)) return;
      const bbox = boundsToBbox(b);
      lastBbox.current = bbox;
      lastZoom.current = zoom;

      const seq = ++requestSeq.current;
      setLoading(true);
      try {
        const [segs, cells] = await Promise.all([
          roadsEnabled ? fetchRoadSegments(bbox, zoom).catch(() => [] as RoadSegment[]) : Promise.resolve([]),
          riskEnabled ? fetchRiskHeatmap(bbox, { horizon: riskHorizon, riskType }).catch(() => [] as RiskHeatmapCell[]) : Promise.resolve([]),
        ]);
        if (seq !== requestSeq.current) return; // a newer request already won
        setSegments(segs);
        setRisk(cells);
        // Both endpoints cap at 5000 rows. Hitting the cap means the user is
        // looking at more network than the API will return, so the layer is
        // incomplete — say so rather than implying full coverage.
        wasTruncated.current = segs.length >= 5000 || cells.length >= 5000;
        setTruncated(wasTruncated.current);
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [map, roadsEnabled, riskEnabled, riskHorizon, riskType],
  );

  useMapEvents({
    moveend: () => {
      if (debounce.current) clearTimeout(debounce.current);
      debounce.current = setTimeout(() => load(), 450);
    },
  });

  // Re-run on toggle (force, since the viewport hasn't moved) and on mount.
  // Deferred by a tick rather than called in the effect body: load() sets
  // loading/segments synchronously, which cascades a render from inside an
  // effect (react-hooks/set-state-in-effect). moveend goes through its own
  // debounce timer, so it was never affected.
  useEffect(() => {
    const t = setTimeout(() => load(true), 0);
    return () => {
      clearTimeout(t);
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [load]);

  return { segments, risk, loading, truncated };
}