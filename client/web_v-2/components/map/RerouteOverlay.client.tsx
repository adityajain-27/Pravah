"use client";

import { useEffect, useMemo } from "react";
import L from "leaflet";
import { Marker, Polyline, useMap } from "react-leaflet";
import { resolveCssVar } from "@/lib/map/colors";
import { midpointWithBearing } from "@/lib/map/geometry";
import { ROUTE_PANE, ensurePane } from "@/lib/map/panes";
import { useMapTheme } from "@/lib/map/useMapEnv";

export interface RerouteOverlayProps {
  /** Leaflet [lat, lng][] (convert route {lat,lng} points with pointToLatLng). */
  oldPath?: [number, number][] | null;
  newPath?: [number, number][] | null;
  /** Fit the map to both paths when they change. */
  fit?: boolean;
}

function arrowIcon(deg: number, color: string, casing: string) {
  return L.divIcon({
    className: "pravah-marker",
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" focusable="false"><g transform="rotate(${Math.round(deg)} 11 11)"><path d="M11 3L17 17L11 13.5L5 17z" fill="${color}" stroke="${casing}" stroke-width="1.6" stroke-linejoin="round"/></g></svg>`,
  });
}

export default function RerouteOverlay({ oldPath, newPath, fit = false }: RerouteOverlayProps) {
  const map = useMap();
  const theme = useMapTheme();
  const colors = useMemo(
    () => (void theme, { old: resolveCssVar("--ink-3"), fresh: resolveCssVar("--info"), casing: resolveCssVar("--paper") }),
    [theme],
  );
  const pane = useMemo(() => ensurePane(map, ROUTE_PANE, 420), [map]);
  const mid = useMemo(() => (newPath ? midpointWithBearing(newPath) : null), [newPath]);
  const icon = useMemo(() => (mid ? arrowIcon(mid.bearing, colors.fresh, colors.casing) : null), [mid, colors]);

  useEffect(() => {
    if (!fit) return;
    const all = [...(oldPath ?? []), ...(newPath ?? [])];
    if (all.length < 2) return;
    map.fitBounds(L.latLngBounds(all), { padding: [40, 40], animate: false });
  }, [map, fit, oldPath, newPath]);

  return (
    <>
      {oldPath && oldPath.length > 1 ? (
        <Polyline
          positions={oldPath}
          pane={pane}
          interactive={false}
          pathOptions={{ color: colors.old, weight: 4, opacity: 0.85, dashArray: "4 8", lineCap: "round" }}
        />
      ) : null}
      {newPath && newPath.length > 1 ? (
        <>
          <Polyline
            positions={newPath}
            pane={pane}
            interactive={false}
            pathOptions={{ color: colors.casing, weight: 10, opacity: 0.9, lineCap: "round", lineJoin: "round" }}
          />
          <Polyline
            positions={newPath}
            pane={pane}
            interactive={false}
            pathOptions={{ color: colors.fresh, weight: 6, opacity: 1, lineCap: "round", lineJoin: "round" }}
          />
        </>
      ) : null}
      {mid && icon ? <Marker position={mid.point} icon={icon} interactive={false} keyboard={false} /> : null}
    </>
  );
}
