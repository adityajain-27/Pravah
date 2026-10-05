"use client";

import { MapContainer, TileLayer, CircleMarker, Circle } from "react-leaflet";
import "leaflet/dist/leaflet.css";

/** Small map pinned on one field report's GPS fix, with its accuracy radius. */
export default function ReportLocationMap({ lat, lon, accuracyM }: { lat: number; lon: number; accuracyM?: number | null }) {
  return (
    <MapContainer center={[lat, lon]} zoom={13} scrollWheelZoom={false} className="h-56 w-full rounded-xl">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />
      {accuracyM && accuracyM > 0 ? (
        <Circle center={[lat, lon]} radius={accuracyM} pathOptions={{ color: "#dc2626", weight: 1, fillOpacity: 0.1 }} />
      ) : null}
      <CircleMarker center={[lat, lon]} radius={9} pathOptions={{ color: "#fff", weight: 2, fillColor: "#dc2626", fillOpacity: 1 }} />
    </MapContainer>
  );
}
