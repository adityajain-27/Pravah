"use client";
import { MapContainer, TileLayer, Marker, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect } from "react";

function dot(color: string) {
  return L.divIcon({
    html: `<div style="width:12px;height:12px;border-radius:999px;background:${color};box-shadow:0 0 0 3px rgba(255,255,255,0.9)"></div>`,
    className: "",
    iconSize: [12, 12],
    iconAnchor: [6, 6],
  });
}

function FitBounds({ positions }: { positions: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (positions.length >= 2) map.fitBounds(positions, { padding: [40, 40] });
  }, [positions, map]);
  return null;
}

export function RouteMapView({
  origin,
  destination,
  geometry,
}: {
  origin: { lat: number; lon: number } | null;
  destination: { lat: number; lon: number } | null;
  geometry: [number, number][] | null; // [lat, lon][]
}) {
  const fallbackCenter: [number, number] = [25.3, 92.6];
  const positions: [number, number][] =
    geometry?.length ? geometry : origin && destination ? [[origin.lat, origin.lon], [destination.lat, destination.lon]] : [];

  const bounds: L.LatLngBoundsLiteral = [[21.5, 88.0], [29.5, 97.5]];
  return (
    <MapContainer 
      center={origin ? [origin.lat, origin.lon] : fallbackCenter} 
      zoom={origin ? 7 : 6} 
      minZoom={6}
      maxBounds={bounds}
      maxBoundsViscosity={1.0}
      zoomControl={false} 
      className="h-full w-full" 
      style={{ background: "#eaf1ec" }}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />
      {positions.length >= 2 && <FitBounds positions={positions} />}
      {origin && <Marker position={[origin.lat, origin.lon]} icon={dot("#0d9488")} />}
      {destination && <Marker position={[destination.lat, destination.lon]} icon={dot("#dc2626")} />}
      {positions.length >= 2 && <Polyline positions={positions} pathOptions={{ color: "#0d9488", weight: 4, opacity: 0.85 }} />}
    </MapContainer>
  );
}