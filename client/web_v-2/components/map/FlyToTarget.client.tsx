"use client";

import { useEffect } from "react";
import { useMap } from "react-leaflet";
import { usePrefersReducedMotion } from "@/lib/map/useMapEnv";

export interface FlyToTargetProps {
  /** API order (lat/lon). Changing lat/lon/zoom triggers a fly; null does nothing. */
  target: { lat: number; lon: number; zoom?: number } | null;
}

export default function FlyToTarget({ target }: FlyToTargetProps) {
  const map = useMap();
  const reduced = usePrefersReducedMotion();
  const lat = target?.lat;
  const lon = target?.lon;
  const zoom = target?.zoom;

  useEffect(() => {
    if (lat === undefined || lon === undefined) return;
    const z = zoom ?? Math.max(map.getZoom(), 12);
    if (reduced) map.setView([lat, lon], z, { animate: false });
    else map.flyTo([lat, lon], z, { duration: 1 });
  }, [map, lat, lon, zoom, reduced]);

  return null;
}
