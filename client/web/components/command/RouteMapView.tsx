"use client";
import { MapContainer, TileLayer, Marker, Polyline, Polygon, Circle, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef } from "react";
import { useDashboardStore } from "@/store/dashboardStore";
import { multiLineCoords, pointCoords, polygonCoords, type Severity } from "@/lib/types/api";
import { timeAgo, titleize } from "@/lib/format";

// Same severity palette CommandMapView.tsx uses for the fleet-overview
// map — kept in sync manually since each map file already defines its own
// marker/line styling rather than sharing a components/command/mapStyles
// module (no such shared file exists yet).
const SEVERITY_COLOR: Record<Severity, string> = {
  unknown: "#9ca3af",
  low: "#0284c7",
  medium: "#d97706",
  high: "#ea580c",
  critical: "#dc2626",
};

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

function MapResizer() {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize();
    const container = map.getContainer();
    if (!container) return;
    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [map]);
  return null;
}

function FitBounds({
  positions,
  trailRef,
}: {
  positions: [number, number][];
  trailRef: { current: [number, number][] | null | undefined };
}) {
  const map = useMap();
  useEffect(() => {
    if (positions.length < 2) return;
    const bounds = [...positions, ...(trailRef.current?.length ? trailRef.current : [])];
    map.fitBounds(bounds, { padding: [40, 40] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions, map]);
  return null;
}

export type RouteClickInfo = {
  label: string;
  distanceKm: number | null;
  durationH: number | null;
  /** Shown on the OLD (pre-reroute) line's own popup, when known. */
  previousDistanceKm?: number | null;
  /** new - previous, only when both sides are known. */
  distanceDeltaKm?: number | null;
  durationDeltaH?: number | null;
  /** "<Disruption type> disruption blocking the previous route", from the
   *  trip_reroutes row that produced this path. */
  reason?: string | null;
};

export type TruckClickInfo = {
  regNo: string | null;
  driverName: string | null;
  vehicleType: string | null;
  gvwTonnes: number | null;
  heightM: number | null;
  widthM: number | null;
  speedKmh: number | null;
  lastPingAt: string | null;
};

export function RouteMapView({
  origin,
  destination,
  geometry,
  /**
   * The route as it stood BEFORE a reroute (or the alternate router's path in
   * Compare mode) — drawn faint and dashed behind `geometry`.
   */
  plannedGeometry,
  activeColor = "#0d9488",
  plannedColor = "#94a3b8",
  plannedLabel = "Previous route",
  trail,
  routeInfo,
  truckInfo,
}: {
  origin: { lat: number; lon: number } | null;
  destination: { lat: number; lon: number } | null;
  geometry: [number, number][] | null; // [lat, lon][]
  plannedGeometry?: [number, number][] | null;
  activeColor?: string;
  plannedColor?: string;
  plannedLabel?: string;
  /**
   * Where the vehicle has ACTUALLY been, from GPS pings — as opposed to
   * `geometry`, which is where it was told to go. Drawn dashed and on top so
   * the divergence between plan and reality is the visible thing.
   */
  trail?: [number, number][] | null;
  /** Shown in a popup when the active route line is clicked. */
  routeInfo?: RouteClickInfo | null;
  /** Shown in a popup when the truck marker is clicked. */
  truckInfo?: TruckClickInfo | null;
}) {
  const disruptions = useDashboardStore((s) => s.disruptions);

  // Persistent affected-area outline for every active disruption — supports
  // Type-A corridor lines (LineString/MultiLineString), Type-B Polygon buffers,
  // or Point-only circles.
  const bufferShapes = useMemo(
    () =>
      disruptions
        .filter((d) => d.status === "active")
        .map((d) => ({
          d,
          lines: multiLineCoords(d.geom),
          ring: polygonCoords(d.geom),
          point: pointCoords(d.geom_centroid),
        }))
        .filter((x) => x.lines || x.ring || x.point),
    [disruptions],
  );

  const fallbackCenter: [number, number] = [25.3, 92.6];
  const positions: [number, number][] =
    geometry?.length ? geometry : origin && destination ? [[origin.lat, origin.lon], [destination.lat, destination.lon]] : [];

  const showPlanned =
    plannedGeometry && plannedGeometry.length >= 2 && plannedGeometry !== geometry;

  const fitTo = useMemo(
    () => [...positions, ...(showPlanned ? plannedGeometry! : [])],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geometry, showPlanned, plannedGeometry, origin?.lat, origin?.lon, destination?.lat, destination?.lon],
  );
  const trailRef = useRef(trail);
  useEffect(() => {
    trailRef.current = trail;
  }, [trail]);
  const last = trail?.length ? trail[trail.length - 1] : null;

  const bounds: L.LatLngBoundsLiteral = [[21.5, 88.0], [29.5, 97.5]];
  return (
    <div data-lenis-prevent className="relative h-full w-full">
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
        <MapResizer />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />

        {bufferShapes.map(({ d, lines, ring, point }) => {
          const popup = (
            <Popup>
              <div className="text-[12px]">
                <p className="font-semibold text-neutral-900">
                  {titleize(d.type)} · Disruption #{d.disruption_id}
                </p>
                {d.title && <p className="mt-0.5 text-neutral-700">{d.title}</p>}
                <p className="mt-1 text-neutral-600 capitalize">{d.severity} severity</p>
                <p className="mt-1 text-neutral-500">Started {timeAgo(d.started_at)}</p>
              </div>
            </Popup>
          );
          if (lines && lines.length > 0) {
            return lines.map((lineCoordsArr, idx) => (
              <Polyline
                key={`corridor-${d.disruption_id}-${idx}`}
                positions={lineCoordsArr}
                pathOptions={{
                  color: SEVERITY_COLOR[d.severity],
                  weight: 7,
                  opacity: 0.9,
                }}
              >
                {popup}
              </Polyline>
            ));
          }
          return ring ? (
            <Polygon
              key={`buffer-${d.disruption_id}`}
              positions={ring}
              pathOptions={{
                color: SEVERITY_COLOR[d.severity],
                fillColor: SEVERITY_COLOR[d.severity],
                fillOpacity: 0.18,
                weight: 1.5,
                dashArray: "5 5",
              }}
            >
              {popup}
            </Polygon>
          ) : (
            <Circle
              key={`buffer-${d.disruption_id}`}
              center={[point!.lat, point!.lon]}
              radius={1000}
              pathOptions={{
                color: SEVERITY_COLOR[d.severity],
                fillColor: SEVERITY_COLOR[d.severity],
                fillOpacity: 0.18,
                weight: 1.5,
                dashArray: "5 5",
              }}
            >
              {popup}
            </Circle>
          );
        })}

        {fitTo.length >= 2 && <FitBounds positions={fitTo} trailRef={trailRef} />}
        {origin && <Marker position={[origin.lat, origin.lon]} icon={dot("#0d9488")} />}
        {destination && <Marker position={[destination.lat, destination.lon]} icon={dot("#dc2626")} />}

        {showPlanned && (
          <Polyline
            positions={plannedGeometry!}
            pathOptions={{ color: plannedColor, weight: 3.5, opacity: 0.65, dashArray: "6 6" }}
          >
            <Popup>
              <div className="text-[12px]">
                <p className="font-semibold text-neutral-900">{plannedLabel}</p>
                {routeInfo?.previousDistanceKm != null && (
                  <p className="mt-1 text-neutral-600">{routeInfo.previousDistanceKm} km</p>
                )}
              </div>
            </Popup>
          </Polyline>
        )}

        {positions.length >= 2 && (
          <Polyline positions={positions} pathOptions={{ color: activeColor, weight: 4.5, opacity: 0.9 }}>
            {routeInfo && (
              <Popup>
                <div className="text-[12px]">
                  <p className="font-semibold text-neutral-900">{routeInfo.label}</p>
                  <p className="mt-1 text-neutral-600">
                    {routeInfo.distanceKm != null ? `${routeInfo.distanceKm} km` : "Distance unknown"}
                    {routeInfo.durationH != null ? ` · ${routeInfo.durationH} h drive` : ""}
                  </p>
                  {routeInfo.distanceDeltaKm != null && (
                    <p className="mt-1 text-neutral-600">
                      {routeInfo.distanceDeltaKm >= 0 ? "+" : ""}
                      {routeInfo.distanceDeltaKm} km vs. previous route
                      {routeInfo.durationDeltaH != null
                        ? ` · ${routeInfo.durationDeltaH >= 0 ? "+" : ""}${routeInfo.durationDeltaH} h`
                        : ""}
                    </p>
                  )}
                  {routeInfo.reason && (
                    <p className="mt-1.5 border-t border-neutral-100 pt-1.5 text-neutral-500">{routeInfo.reason}</p>
                  )}
                </div>
              </Popup>
            )}
          </Polyline>
        )}

        {trail && trail.length >= 2 && (
          <Polyline positions={trail} pathOptions={{ color: "#1d4ed8", weight: 3, opacity: 0.9, dashArray: "5 4" }} />
        )}
        {last && (
          <Marker position={last} icon={truckIcon()} zIndexOffset={500}>
            {truckInfo && (
              <Popup>
                <div className="text-[12px]">
                  <p className="font-semibold text-neutral-900">{truckInfo.regNo ?? "Truck"}</p>
                  <p className="mt-1 text-neutral-600">{truckInfo.driverName ?? "Driver unassigned"}</p>
                  <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-0.5 text-neutral-500">
                    {truckInfo.vehicleType && (
                      <>
                        <dt>Type</dt>
                        <dd className="capitalize text-neutral-800">{truckInfo.vehicleType}</dd>
                      </>
                    )}
                    {truckInfo.gvwTonnes != null && (
                      <>
                        <dt>GVW</dt>
                        <dd className="text-neutral-800">{truckInfo.gvwTonnes} t</dd>
                      </>
                    )}
                    {truckInfo.heightM != null && (
                      <>
                        <dt>Height</dt>
                        <dd className="text-neutral-800">{truckInfo.heightM} m</dd>
                      </>
                    )}
                    {truckInfo.widthM != null && (
                      <>
                        <dt>Width</dt>
                        <dd className="text-neutral-800">{truckInfo.widthM} m</dd>
                      </>
                    )}
                    {truckInfo.speedKmh != null && (
                      <>
                        <dt>Speed</dt>
                        <dd className="text-neutral-800">{Math.round(truckInfo.speedKmh)} km/h</dd>
                      </>
                    )}
                  </dl>
                </div>
              </Popup>
            )}
          </Marker>
        )}
      </MapContainer>
    </div>
  );
}