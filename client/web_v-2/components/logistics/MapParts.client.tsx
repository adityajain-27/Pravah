"use client";

// Leaflet-touching layers for the logistics maps. Import via ./MapParts (dynamic, ssr:false).

import { useEffect, useMemo } from "react";
import L from "leaflet";
import { Marker, Polyline, useMap, useMapEvents } from "react-leaflet";
import { SEGMENT_STATUS_META, type SegmentStatus } from "@/components/ui/status-meta";
import { resolveCssVar, resolveStatusColor } from "@/lib/map/colors";
import { ensurePane, ROUTE_PANE } from "@/lib/map/panes";
import { useMapTheme } from "@/lib/map/useMapEnv";

type Path = [number, number][];

export function ClickToPick({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

/** Lettered pin (A/B/...) so origin and destination never rely on colour. */
export function PointPin({ position, letter, label }: { position: [number, number]; letter: string; label: string }) {
  const icon = useMemo(
    () =>
      L.divIcon({
        className: "pravah-marker",
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `<span style="display:flex;width:28px;height:28px;align-items:center;justify-content:center;border-radius:9999px;background:var(--ink);color:var(--on-ink,#fff);border:2px solid var(--paper);font:600 13px/1 var(--font-ui,system-ui)" aria-hidden="true">${letter}</span>`,
      }),
    [letter],
  );
  return <Marker position={position} icon={icon} keyboard={false} title={label} alt={label} />;
}

export function FitPath({ paths, token }: { paths: Path[]; token: string }) {
  const map = useMap();
  useEffect(() => {
    const all = paths.flat();
    if (all.length < 2) return;
    map.fitBounds(L.latLngBounds(all), { padding: [36, 36], animate: false });
    // token encodes the identity of what is shown, so arrays rebuilt each render do not refit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, token]);
  return null;
}

export interface AltLine {
  id: number;
  path: Path;
}

export function AltLines({ lines, selected, onSelect }: { lines: AltLine[]; selected: number; onSelect: (id: number) => void }) {
  const map = useMap();
  const theme = useMapTheme();
  const colors = useMemo(() => (void theme, { alt: resolveCssVar("--ink-3"), main: resolveCssVar("--info"), casing: resolveCssVar("--paper") }), [theme]);
  const pane = useMemo(() => ensurePane(map, ROUTE_PANE, 420), [map]);
  const others = lines.filter((l) => l.id !== selected);
  const current = lines.find((l) => l.id === selected);
  return (
    <>
      {others.map((l) => (
        <Polyline
          key={l.id}
          positions={l.path}
          pane={pane}
          eventHandlers={{ click: () => onSelect(l.id) }}
          pathOptions={{ color: colors.alt, weight: 5, opacity: 0.8, dashArray: "2 8", lineCap: "round" }}
        />
      ))}
      {current ? (
        <>
          <Polyline positions={current.path} pane={pane} interactive={false} pathOptions={{ color: colors.casing, weight: 10, opacity: 0.9, lineCap: "round", lineJoin: "round" }} />
          <Polyline positions={current.path} pane={pane} interactive={false} pathOptions={{ color: colors.main, weight: 6, lineCap: "round", lineJoin: "round" }} />
        </>
      ) : null}
    </>
  );
}

export interface FlaggedLine {
  id: string;
  status: SegmentStatus;
  path: Path;
}

export function FlaggedLines({ lines }: { lines: FlaggedLine[] }) {
  const map = useMap();
  const theme = useMapTheme();
  const pane = useMemo(() => ensurePane(map, "pravah-flagged", 430), [map]);
  const styled = useMemo(
    () => (void theme, lines.map((l) => ({ ...l, color: resolveStatusColor(l.status), meta: SEGMENT_STATUS_META[l.status] }))),
    [lines, theme],
  );
  return (
    <>
      {styled.map((l) => (
        <Polyline
          key={l.id}
          positions={l.path}
          pane={pane}
          interactive={false}
          pathOptions={{ color: l.color, weight: l.meta.weight + 2, dashArray: l.meta.dash, opacity: 1 }}
        />
      ))}
    </>
  );
}

export function TrailLine({ path }: { path: Path }) {
  const map = useMap();
  const theme = useMapTheme();
  const pane = useMemo(() => ensurePane(map, ROUTE_PANE, 420), [map]);
  const color = useMemo(() => (void theme, resolveCssVar("--brand")), [theme]);
  if (path.length < 2) return null;
  return <Polyline positions={path} pane={pane} interactive={false} pathOptions={{ color, weight: 3, opacity: 0.9, dashArray: "1 6", lineCap: "round" }} />;
}
