"use client";

import "leaflet/dist/leaflet.css";
import "./map.css";
import { useEffect, useRef } from "react";
import { MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { boundsToBbox } from "@/lib/geo";
import { useT } from "@/lib/i18n";
import { useMapTheme, usePrefersReducedMotion } from "@/lib/map/useMapEnv";
import { cn } from "@/lib/utils";
import { MapControls } from "./MapControls.client";
import { DEFAULT_CENTER, DEFAULT_ZOOM, type MapCanvasProps } from "./types";

// NE India (lat 21.9-29.5, lon 88-97.5) padded by ~3 degrees.
const MAX_BOUNDS: [[number, number], [number, number]] = [
  [18.5, 84.5],
  [32.5, 101],
];

const CARTO = "https://{s}.basemaps.cartocdn.com";
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';

function MoveWatcher({ onMoveEnd }: { onMoveEnd?: MapCanvasProps["onMoveEnd"] }) {
  const map = useMap();
  const cb = useRef(onMoveEnd);
  useEffect(() => {
    cb.current = onMoveEnd;
  });
  const emit = () => cb.current?.(boundsToBbox(map.getBounds()), map.getZoom());
  useMapEvents({ moveend: emit });
  useEffect(() => {
    cb.current?.(boundsToBbox(map.getBounds()), map.getZoom());
  }, [map]);
  return null;
}

function ClickWatcher({ onMapClick }: { onMapClick?: MapCanvasProps["onMapClick"] }) {
  const cb = useRef(onMapClick);
  useEffect(() => {
    cb.current = onMapClick;
  });
  useMapEvents({ click: (e) => cb.current?.({ lat: e.latlng.lat, lon: e.latlng.lng }) });
  return null;
}

export default function MapCanvasInner({
  center = DEFAULT_CENTER,
  zoom = DEFAULT_ZOOM,
  onMoveEnd,
  onMapClick,
  className,
  layerMenu,
  children,
}: MapCanvasProps) {
  const t = useT("map");
  const theme = useMapTheme();
  const reduced = usePrefersReducedMotion();

  // Base tiles are ALWAYS the light style: globals.css inverts `.base-tiles` in dark
  // (--map-filter), so a dark style here would be inverted back to light. Only the
  // label layer follows the theme (light text on dark), as the filter does not touch it.
  const labelStyle = theme === "dark" ? "dark_only_labels" : "light_only_labels";

  return (
    <div role="region" aria-label={t("aria.map")} className={cn("relative isolate h-full w-full overflow-hidden", className)}>
      <MapContainer
        center={center}
        zoom={zoom}
        minZoom={5}
        maxBounds={MAX_BOUNDS}
        maxBoundsViscosity={0.8}
        worldCopyJump
        zoomControl={false}
        preferCanvas
        zoomAnimation={!reduced}
        fadeAnimation={!reduced}
        markerZoomAnimation={!reduced}
        inertia={!reduced}
        className="pravah-map h-full w-full bg-sunken"
      >
        <TileLayer
          url={`${CARTO}/light_nolabels/{z}/{x}/{y}{r}.png`}
          subdomains="abcd"
          maxZoom={19}
          className="base-tiles"
          attribution={ATTRIBUTION}
          zIndex={1}
        />
        <TileLayer
          key={labelStyle}
          url={`${CARTO}/${labelStyle}/{z}/{x}/{y}{r}.png`}
          subdomains="abcd"
          maxZoom={19}
          className="label-tiles"
          zIndex={2}
        />
        <MoveWatcher onMoveEnd={onMoveEnd} />
        {onMapClick ? <ClickWatcher onMapClick={onMapClick} /> : null}
        <MapControls layerMenu={layerMenu} />
        {children}
      </MapContainer>
    </div>
  );
}
