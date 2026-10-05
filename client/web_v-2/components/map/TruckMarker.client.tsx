"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import { useMap } from "react-leaflet";
import { useT } from "@/lib/i18n";
import { truckGlyphSvg } from "@/lib/map/glyphs";
import { usePrefersReducedMotion } from "@/lib/map/useMapEnv";

export interface TruckMarkerProps {
  tripId: number | string;
  /** Leaflet [lat, lng]; null hides the marker. From useTripTrack(tripId).position. */
  position: [number, number] | null;
  heading?: number | null;
  stale?: boolean;
  onSelect?: () => void;
}

const LERP_MS = 1000;

export default function TruckMarker({ tripId, position, heading = null, stale = false, onSelect }: TruckMarkerProps) {
  const map = useMap();
  const t = useT("map");
  const reduced = usePrefersReducedMotion();
  const markerRef = useRef<L.Marker | null>(null);
  const iconKey = useRef("");
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  });
  const lat = position?.[0];
  const lng = position?.[1];
  const snapped = heading == null ? null : Math.round(heading / 15) * 15; // avoid rebuilding the icon (and losing focus) every ping
  const label = t(stale ? "truck.ariaStale" : "truck.aria", { id: tripId });

  useEffect(() => {
    if (lat === undefined || lng === undefined) {
      markerRef.current?.remove();
      markerRef.current = null;
      iconKey.current = "";
      return;
    }
    let marker = markerRef.current;
    const key = `${snapped}|${stale}`;
    const makeIcon = () =>
      L.divIcon({ className: "pravah-marker", html: truckGlyphSvg(snapped, stale), iconSize: [30, 30], iconAnchor: [15, 15] });
    const applyLabel = () => marker?.getElement()?.setAttribute("aria-label", label);

    if (!marker) {
      marker = L.marker([lat, lng], { icon: makeIcon(), keyboard: true, title: label, zIndexOffset: 500, bubblingMouseEvents: false });
      marker.on("click", () => onSelectRef.current?.());
      marker.on("add", applyLabel);
      marker.addTo(map);
      markerRef.current = marker;
      iconKey.current = key;
      applyLabel();
      return;
    }
    if (iconKey.current !== key) {
      marker.setIcon(makeIcon());
      iconKey.current = key;
    }
    marker.options.title = label;
    applyLabel();

    const from = marker.getLatLng();
    if (reduced || (from.lat === lat && from.lng === lng)) {
      marker.setLatLng([lat, lng]);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / LERP_MS);
      marker.setLatLng([from.lat + (lat - from.lat) * k, from.lng + (lng - from.lng) * k]);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [map, lat, lng, snapped, stale, label, reduced]);

  useEffect(
    () => () => {
      markerRef.current?.remove();
      markerRef.current = null;
    },
    [],
  );

  return null;
}
