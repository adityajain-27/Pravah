"use client";

import { useMapEvents } from "react-leaflet";
import L from "leaflet";

interface MapContextMenuProps {
  onRightClick: (coords: { lat: number; lng: number; zoom: number }) => void;
  onZoomToast?: (message: string) => void;
}

export function MapContextMenu({ onRightClick, onZoomToast }: MapContextMenuProps) {
  useMapEvents({
    contextmenu(e: L.LeafletMouseEvent) {
      // Suppress browser default context menu
      e.originalEvent.preventDefault();

      const map = e.target;
      const currentZoom = map.getZoom();

      // If user is zoomed out too far, zoom in to the road so they can pinpoint accurately
      if (currentZoom < 11) {
        map.flyTo(e.latlng, 13, { duration: 0.8 });
        onZoomToast?.("Zoomed in for accuracy. Right-click the road to log disruption.");
        return;
      }

      onRightClick({
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
        zoom: currentZoom,
      });
    },
  });

  return null;
}
