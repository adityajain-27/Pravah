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
import type { RiskHeatmapCell, RoadSegment } from "@/lib/types/api";

// Pad the requested box slightly beyond the viewport so a small drag doesn't
// immediately reveal unpainted edges.
const PAD = 0.15;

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

/** Fetch only when the view moved enough to matter — a 1px nudge shouldn't refetch. */
function movedEnough(a: Bbox | null, b: Bbox, zoomChanged: boolean): boolean {
  if (!a || zoomChanged) return true;
  const w = b.maxLon - b.minLon;
  const h = b.maxLat - b.minLat;
  return (
    Math.abs(a.minLon - b.minLon) > w * 0.25 ||
    Math.abs(a.minLat - b.minLat) > h * 0.25 ||
    Math.abs(a.maxLon - b.maxLon) > w * 0.25 ||
    Math.abs(a.maxLat - b.maxLat) > h * 0.25
  );
}

type Options = { roadsEnabled: boolean; riskEnabled: boolean };

export function useNetworkLayers({ roadsEnabled, riskEnabled }: Options) {
  const map = useMap();
  const [segments, setSegments] = useState<RoadSegment[]>([]);
  const [risk, setRisk] = useState<RiskHeatmapCell[]>([]);
  const [loading, setLoading] = useState(false);
  const [truncated, setTruncated] = useState(false);

  const lastBbox = useRef<Bbox | null>(null);
  const lastZoom = useRef<number | null>(null);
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
      const bbox = boundsToBbox(map.getBounds());
      if (!force && !movedEnough(lastBbox.current, bbox, zoom !== lastZoom.current)) return;
      lastBbox.current = bbox;
      lastZoom.current = zoom;

      const seq = ++requestSeq.current;
      setLoading(true);
      try {
        const [segs, cells] = await Promise.all([
          roadsEnabled ? fetchRoadSegments(bbox, zoom).catch(() => [] as RoadSegment[]) : Promise.resolve([]),
          riskEnabled ? fetchRiskHeatmap(bbox, { horizon: "24h" }).catch(() => [] as RiskHeatmapCell[]) : Promise.resolve([]),
        ]);
        if (seq !== requestSeq.current) return; // a newer request already won
        setSegments(segs);
        setRisk(cells);
        // Both endpoints cap at 5000 rows. Hitting the cap means the user is
        // looking at more network than the API will return, so the layer is
        // incomplete — say so rather than implying full coverage.
        setTruncated(segs.length >= 5000 || cells.length >= 5000);
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [map, roadsEnabled, riskEnabled],
  );

  useMapEvents({
    moveend: () => {
      if (debounce.current) clearTimeout(debounce.current);
      debounce.current = setTimeout(() => load(), 350);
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
