"use client";
import { MapContainer, TileLayer, Marker, Polyline, Circle, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useState } from "react";
import { MapContextMenu } from "@/components/command/MapContextMenu";
import { LogDisruptionDialog } from "@/components/command/LogDisruptionDialog";
import { useDashboardStore } from "@/store/dashboardStore";

function dot(color: string) {
  return L.divIcon({
    html: `<div style="width:12px;height:12px;border-radius:999px;background:${color};box-shadow:0 0 0 3px rgba(255,255,255,0.9)"></div>`,
    className: "",
    iconSize: [12, 12],
    iconAnchor: [6, 6],
  });
}

/** The vehicle's last known position — a truck badge, not another route dot. */
function truckIcon() {
  return L.divIcon({
    html: `<div style="width:22px;height:22px;border-radius:999px;background:#1d4ed8;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;color:white;font-size:11px;font-weight:700">▲</div>`,
    className: "",
    iconSize: [22, 22],
    iconAnchor: [11, 11],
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
  trail,
}: {
  origin: { lat: number; lon: number } | null;
  destination: { lat: number; lon: number } | null;
  geometry: [number, number][] | null; // [lat, lon][]
  /**
   * Where the vehicle has ACTUALLY been, from GPS pings — as opposed to
   * `geometry`, which is where it was told to go. Drawn dashed and on top so
   * the divergence between plan and reality is the visible thing.
   */
  trail?: [number, number][] | null;
}) {
  const refreshDisruptions = useDashboardStore((s) => s.refreshDisruptions);

  const [contextCoords, setContextCoords] = useState<{ lat: number; lng: number; zoom: number } | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [zoomToast, setZoomToast] = useState<string | null>(null);

  const fallbackCenter: [number, number] = [25.3, 92.6];
  const positions: [number, number][] =
    geometry?.length ? geometry : origin && destination ? [[origin.lat, origin.lon], [destination.lat, destination.lon]] : [];

  // Fit to plan + trail together — a truck that's gone off-route otherwise
  // ends up off-screen.
  const fitTo = trail?.length ? [...positions, ...trail] : positions;
  const last = trail?.length ? trail[trail.length - 1] : null;

  const bounds: L.LatLngBoundsLiteral = [[21.5, 88.0], [29.5, 97.5]];
  return (
    <div className="relative h-full w-full">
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
        <MapContextMenu
          onRightClick={(coords) => {
            setContextCoords(coords);
            setDialogOpen(true);
          }}
          onZoomToast={(msg) => {
            setZoomToast(msg);
            setTimeout(() => setZoomToast(null), 3500);
          }}
        />

        {/* 1km Buffer preview circle when logging dialog is open */}
        {dialogOpen && contextCoords && (
          <Circle
            center={[contextCoords.lat, contextCoords.lng]}
            radius={1000}
            pathOptions={{
              color: "#dc2626",
              fillColor: "#ef4444",
              fillOpacity: 0.25,
              weight: 2,
              dashArray: "5 5",
            }}
          />
        )}

        {fitTo.length >= 2 && <FitBounds positions={fitTo} />}
        {origin && <Marker position={[origin.lat, origin.lon]} icon={dot("#0d9488")} />}
        {destination && <Marker position={[destination.lat, destination.lon]} icon={dot("#dc2626")} />}
        {positions.length >= 2 && <Polyline positions={positions} pathOptions={{ color: "#0d9488", weight: 4, opacity: 0.85 }} />}

        {trail && trail.length >= 2 && (
          <Polyline positions={trail} pathOptions={{ color: "#1d4ed8", weight: 3, opacity: 0.9, dashArray: "5 4" }} />
        )}
        {last && <Marker position={last} icon={truckIcon()} zIndexOffset={500} />}
      </MapContainer>

      {zoomToast && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-[1500] -translate-x-1/2 rounded-full bg-neutral-900/90 px-4 py-2 text-xs font-medium text-white shadow-xl backdrop-blur-xs">
          {zoomToast}
        </div>
      )}

      <LogDisruptionDialog
        isOpen={dialogOpen}
        coords={contextCoords}
        onClose={() => {
          setDialogOpen(false);
          setContextCoords(null);
        }}
        onDisruptionCreated={() => {
          refreshDisruptions();
        }}
      />
    </div>
  );
}
