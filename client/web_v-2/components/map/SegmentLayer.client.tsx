"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { useMap, useMapEvents } from "react-leaflet";
import { SEGMENT_STATUS_META } from "@/components/ui/status-meta";
import { resolveCssVar, resolveStatusColor } from "@/lib/map/colors";
import { computeTicks } from "@/lib/map/geometry";
import { ensurePane, SEGMENT_PANE } from "@/lib/map/panes";
import { useMapTheme } from "@/lib/map/useMapEnv";
import { lineCoords, type RoadSegment } from "@/lib/types/api";

export interface SegmentLayerProps {
  segments: RoadSegment[];
  /** Click/tap on a road line. Pages must also offer a list fallback for keyboard users. */
  onSelect?: (segment: RoadSegment) => void;
}

type Drawn = { seg: RoadSegment; path: [number, number][] };

const TICK_SPACING_PX = 26;
const TICK_HALF_PX = 7;

function prepare(segments: RoadSegment[]): Drawn[] {
  const out: Drawn[] = [];
  for (const seg of segments) {
    const path = lineCoords(seg.geom);
    if (path) out.push({ seg, path });
  }
  // worst status last so it is drawn on top
  return out.sort(
    (a, b) => (a.seg.status ? SEGMENT_STATUS_META[a.seg.status].order : -1) - (b.seg.status ? SEGMENT_STATUS_META[b.seg.status].order : -1),
  );
}

export default function SegmentLayer({ segments, onSelect }: SegmentLayerProps) {
  const map = useMap();
  const theme = useMapTheme();
  const [zoom, setZoom] = useState(() => map.getZoom());
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  });
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });

  // Roads + casings. Layer creation order is draw order: all casings, then all lines.
  useEffect(() => {
    const pane = ensurePane(map, SEGMENT_PANE, 410);
    const renderer = L.canvas({ pane, padding: 0.4, tolerance: 8 });
    const group = L.featureGroup();
    const owner = new Map<L.Layer, RoadSegment>();
    const paper = resolveCssVar("--paper");
    const unknownColor = resolveCssVar("--ink-3");
    const drawn = prepare(segments);

    for (const { seg, path } of drawn) {
      if (!seg.status) continue;
      const meta = SEGMENT_STATUS_META[seg.status];
      L.polyline(path, {
        renderer,
        pane,
        interactive: false,
        color: paper,
        weight: meta.weight + 3,
        opacity: 0.85,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(group);
    }
    for (const { seg, path } of drawn) {
      const meta = seg.status ? SEGMENT_STATUS_META[seg.status] : null;
      const line = L.polyline(path, {
        renderer,
        pane,
        bubblingMouseEvents: false,
        color: seg.status ? resolveStatusColor(seg.status) : unknownColor,
        weight: meta ? meta.weight : 1.5,
        dashArray: meta ? meta.dash : "1 5",
        opacity: meta ? 0.95 : 0.8,
        lineCap: meta ? "butt" : "round",
        lineJoin: "round",
      });
      owner.set(line, seg);
      line.addTo(group);
    }
    group.on("click", (e: L.LeafletEvent) => {
      const seg = owner.get((e as L.LeafletEvent & { layer: L.Layer }).layer);
      if (seg) onSelectRef.current?.(seg);
    });
    group.addTo(map);
    return () => {
      group.off();
      group.remove();
      renderer.remove();
    };
  }, [map, segments, theme]);

  // Cross-ticks on impassable roads: pixel-spaced, so rebuilt per zoom level.
  useEffect(() => {
    const blocked = prepare(segments).filter((d) => d.seg.status === "impassable");
    if (blocked.length === 0) return;
    const pane = ensurePane(map, SEGMENT_PANE, 410);
    const renderer = L.canvas({ pane, padding: 0.4 });
    const ticks: [L.LatLng, L.LatLng][] = [];
    for (const { path } of blocked) {
      const px = path.map((p) => map.project(L.latLng(p), zoom));
      for (const [a, b] of computeTicks(px, TICK_SPACING_PX, TICK_HALF_PX, 300)) {
        ticks.push([map.unproject(L.point(a.x, a.y), zoom), map.unproject(L.point(b.x, b.y), zoom)]);
        if (ticks.length >= 3000) break;
      }
    }
    const layer = L.polyline(ticks, {
      renderer,
      pane,
      interactive: false,
      color: resolveStatusColor("impassable"),
      weight: 2.5,
      opacity: 1,
      lineCap: "butt",
    }).addTo(map);
    return () => {
      layer.remove();
      renderer.remove();
    };
  }, [map, segments, theme, zoom]);

  return null;
}

