"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Polyline, Polygon, Circle, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapContextMenu } from "@/components/command/MapContextMenu";
import { LogDisruptionDialog } from "@/components/command/LogDisruptionDialog";
import { useDashboardStore } from "@/store/dashboardStore";
import { lineCoords, pointCoords, polygonCoords, type Severity } from "@/lib/types/api";
import { useNetworkLayers } from "@/components/command/useNetworkLayers";
import { SegmentPanel } from "@/components/command/SegmentPanel";
import { SEGMENT_STATUS_COLOR, SEGMENT_STATUS_LABEL, riskColor } from "@/lib/format";
import { IconLayers, IconMinus, IconPlus, IconLocate, IconMaximize, IconMinimize } from "@/components/marketing/icons";
import { useActiveTrips } from "@/components/command/useActiveTrips";
import { useTripTrail } from "@/components/command/useTripTrail";
import type { Trip } from "@/lib/types/api";

// NER_CENTER replaces the old lib/network-nodes.ts hardcoded node list —
// that file plotted 14 hand-coded coordinates as if they were real network
// nodes, which the spec explicitly forbids. This is just a map-view default
// center (Guwahati), not a data layer. A real node/settlement layer needs
// the /zones and /settlements read routes that don't exist yet (Phase 2).
const NER_CENTER: [number, number] = [26.1445, 91.7362];

// Below this zoom a bbox covers most of the region: 5000 simplified segments
// render as a grey smear that tells you nothing, and the risk layer is worse.
// Both endpoints would still answer — this is a legibility guard, not an API
// limit, so the toggles stay on and just report "zoom in".
const NETWORK_MIN_ZOOM = 9;

type Layer = "hazards" | "roads" | "risk" | "dispatch";
const LAYERS: { id: Layer; label: string }[] = [
  { id: "hazards", label: "Disruptions" },
  { id: "roads", label: "Road status" },
  { id: "risk", label: "Risk 24h" },
  { id: "dispatch", label: "Dispatch" },
];

import { fetchRoute } from "@/lib/api/router";

// One distinct colour per active trip (loops if there are more than 8).
const DISPATCH_COLORS = [
  "#7c3aed", // violet
  "#db2777", // pink
  "#f97316", // orange
  "#0891b2", // cyan
  "#65a30d", // lime
  "#be185d", // rose
  "#b45309", // amber-dark
  "#0369a1", // sky-dark
];

/** The vehicle's last known live GPS position — same badge RouteMapView.tsx
 * uses on the per-trip Dispatch panel, tinted to match this trip's dispatch
 * colour so it's identifiable against the other active trips on one map. */
function truckIcon(color: string) {
  return L.divIcon({
    html: `<div style="width:20px;height:20px;border-radius:999px;background:${color};border:2px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;color:white;font-size:10px;font-weight:700">▲</div>`,
    className: "",
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

/**
 * Joins this trip's WebSocket room (via useTripTrail, same hook
 * TripRoutePanel.tsx uses on Dispatch) and draws its live GPS trail +
 * current-position marker. Without this, Command Center only ever showed
 * each trip's planned ROUTE line — never where the truck actually is right
 * now, which is why starting a simulation moved the truck on Dispatch but
 * nothing visibly changed here.
 */
function LiveTruckLayer({ trip, color }: { trip: Trip; color: string }) {
  const trail = useTripTrail(trip.trip_id);
  if (trail.points.length === 0) return null;

  const last = trail.points[trail.points.length - 1];
  return (
    <>
      {trail.points.length >= 2 && (
        <Polyline
          positions={trail.points}
          pathOptions={{ color, weight: 3, opacity: 0.9, dashArray: "5 4" }}
        />
      )}
      <Marker position={last} icon={truckIcon(color)} zIndexOffset={500} />
    </>
  );
}

function endDot(color: string, label: string) {
  return L.divIcon({
    html: `<div title="${label}" style="width:10px;height:10px;border-radius:999px;background:${color};box-shadow:0 0 0 2px rgba(255,255,255,0.9)"></div>`,
    className: "",
    iconSize: [10, 10],
    iconAnchor: [5, 5],
  });
}

function DispatchTripLine({ trip, color }: { trip: Trip; color: string }) {
  const [positions, setPositions] = useState<[number, number][] | null>(null);
  const [isDashed, setIsDashed] = useState(false);

  useEffect(() => {
    let alive = true;
    async function load() {
      const stored = lineCoords(trip.planned_route_geom);
      if (stored && stored.length >= 25) { // MIN_STORED_PTS
        if (alive) { setPositions(stored); setIsDashed(false); }
        return;
      }

      if (!trip.origin || !trip.destination) return;

      try {
        const originObj = { lat: trip.origin.lat, lon: trip.origin.lng };
        const destObj = { lat: trip.destination.lat, lon: trip.destination.lng };
        const data = await fetchRoute(originObj, destObj, false);
        const r = data?.routes?.[0];
        const coords: [number, number][] | undefined = r?.geometry?.coordinates?.map(
          ([lon, lat]: [number, number]) => [lat, lon] as [number, number]
        );
        if (coords && coords.length >= 2) {
          if (alive) { setPositions(coords); setIsDashed(false); }
          return;
        }
      } catch (e) {
        // Fallback to straight line
      }

      if (alive) {
        setPositions([[trip.origin.lat, trip.origin.lng], [trip.destination.lat, trip.destination.lng]]);
        setIsDashed(true);
      }
    }
    load();
    return () => { alive = false; };
  }, [trip]);

  const label = `TR-${trip.trip_id}`;

  return (
    <>
      {positions && positions.length >= 2 && (
        <Polyline
          positions={positions}
          pathOptions={{
            color,
            weight: 3.5,
            opacity: 0.85,
            dashArray: isDashed ? "6 5" : undefined,
          }}
        />
      )}
      {trip.origin && (
        <Marker
          position={[trip.origin.lat, trip.origin.lng]}
          icon={endDot(color, `${label} origin`)}
        />
      )}
      {trip.destination && (
        <Marker
          position={[trip.destination.lat, trip.destination.lng]}
          icon={endDot(color, `${label} destination`)}
        />
      )}
    </>
  );
}

/** Draws every active trip's planned route as a coloured polyline, plus its
 * live GPS trail + truck marker if it has any pings yet. */
function DispatchRouteLayer({ trips }: { trips: Trip[] }) {
  return (
    <>
      {trips.map((t, i) => {
        const color = DISPATCH_COLORS[i % DISPATCH_COLORS.length];
        return (
          <Fragment key={`dispatch-${t.trip_id}`}>
            <DispatchTripLine trip={t} color={color} />
            <LiveTruckLayer trip={t} color={color} />
          </Fragment>
        );
      })}
    </>
  );
}

const SEVERITY_COLOR: Record<Severity, string> = {
  unknown: "#9ca3af",
  low: "#0284c7",
  medium: "#d97706",
  high: "#ea580c",
  critical: "#dc2626",
};

function divIcon(html: string, size: number) {
  return L.divIcon({ html, className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
}

function incidentIcon(severity: Severity, selected: boolean) {
  const c = SEVERITY_COLOR[severity];
  return divIcon(
    `<div style="width:26px;height:26px;border-radius:999px;background:${c};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.25);border:2px solid ${selected ? "#111827" : "#ffffff"};color:white;font-size:13px;font-weight:700">!</div>`,
    26
  );
}

function ZoomControls({ containerRef }: { containerRef: React.RefObject<HTMLDivElement | null> }) {
  const map = useMap();
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  };

  return (
    <div className="absolute right-4 top-4 z-[1000] flex flex-col gap-1 rounded-full bg-white/95 p-1 shadow-md ring-1 ring-neutral-200">
      <button onClick={() => map.zoomIn()} className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900" aria-label="Zoom in">
        <IconPlus className="h-3.5 w-3.5" />
      </button>
      <button onClick={() => map.zoomOut()} className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900" aria-label="Zoom out">
        <IconMinus className="h-3.5 w-3.5" />
      </button>
      <button onClick={() => map.flyTo(NER_CENTER, 7.5)} className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900" aria-label="Reset view">
        <IconLocate className="h-3.5 w-3.5" />
      </button>
      <button onClick={toggleFullscreen} className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900" aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}>
        {isFullscreen ? <IconMinimize className="h-3.5 w-3.5" /> : <IconMaximize className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}

/**
 * The road-network and risk layers. Split into its own child component
 * because useNetworkLayers depends on useMap()/useMapEvents(), which are only
 * valid inside MapContainer's React context.
 *
 * Only segments that HAVE a segment_state row are drawn. Most of the network
 * has no row at all (segment_state is written on disruption or override), and
 * painting 5000 "open" grey lines over the basemap buries the handful of
 * segments that actually matter.
 */
function NetworkLayers({
  roadsEnabled,
  riskEnabled,
  zoom,
  onSelectSegment,
  onStatus,
}: {
  roadsEnabled: boolean;
  riskEnabled: boolean;
  zoom: number;
  onSelectSegment: (id: string) => void;
  onStatus: (s: { loading: boolean; truncated: boolean; roads: number; risk: number }) => void;
}) {
  const enabled = zoom >= NETWORK_MIN_ZOOM;
  const { segments, risk, loading, truncated } = useNetworkLayers({
    roadsEnabled: roadsEnabled && enabled,
    riskEnabled: riskEnabled && enabled,
  });

  const roadLines = useMemo(
    () =>
      segments
        .filter((s) => s.status && s.status !== "open")
        .map((s) => ({ s, coords: lineCoords(s.geom) }))
        .filter((x) => x.coords),
    [segments],
  );

  const riskLines = useMemo(
    () =>
      risk
        // Below ~20% the colour is indistinguishable from "fine" — drawing it
        // just thickens every road on screen.
        .filter((c) => c.probability >= 0.2)
        .map((c) => ({ c, coords: lineCoords(c.geom) }))
        .filter((x) => x.coords),
    [risk],
  );

  // Report counts/loading up to the parent, which renders the legend and
  // status pill outside MapContainer.
  useEffect(() => {
    onStatus({ loading, truncated, roads: roadLines.length, risk: riskLines.length });
  }, [onStatus, loading, truncated, roadLines.length, riskLines.length]);

  return (
    <>
      {/* Risk under roads: a confirmed status should always win the pixel. */}
      {riskEnabled &&
        enabled &&
        riskLines.map(({ c, coords }) => (
          <Polyline
            key={`risk-${c.segment_id}-${c.risk_type}`}
            positions={coords!}
            pathOptions={{ color: riskColor(c.probability), weight: 7, opacity: 0.28, lineCap: "round" }}
          />
        ))}

      {roadsEnabled &&
        enabled &&
        roadLines.map(({ s, coords }) => (
          <Polyline
            key={`road-${s.segment_id}`}
            positions={coords!}
            pathOptions={{
              color: SEGMENT_STATUS_COLOR[s.status!],
              weight: s.status === "impassable" ? 5 : 4,
              opacity: 0.9,
              // Impassable reads as a hard break in the network, not just
              // another coloured road.
              dashArray: s.status === "impassable" ? "6 5" : undefined,
            }}
            eventHandlers={{ click: () => onSelectSegment(s.segment_id) }}
          />
        ))}
    </>
  );
}

export function CommandMapView() {
  const disruptions = useDashboardStore((s) => s.disruptions);
  const selectedId = useDashboardStore((s) => s.selectedDisruptionId);
  const selectDisruption = useDashboardStore((s) => s.selectDisruption);
  const refreshDisruptions = useDashboardStore((s) => s.refreshDisruptions);

  const activeTrips = useActiveTrips();

  const containerRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Set<Layer>>(new Set<Layer>(["hazards", "roads", "dispatch"]));
  const [zoom, setZoom] = useState(7.5);
  const [selectedSegment, setSelectedSegment] = useState<string | null>(null);
  const [netStatus, setNetStatus] = useState({ loading: false, truncated: false, roads: 0, risk: 0 });

  const [contextCoords, setContextCoords] = useState<{ lat: number; lng: number; zoom: number } | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [zoomToast, setZoomToast] = useState<string | null>(null);

  const toggle = (l: Layer) =>
    setActive((prev) => {
      const next = new Set(prev);
      if (next.has(l)) next.delete(l);
      else next.add(l);
      return next;
    });

  // Stable identities: NetworkLayers/ZoomWatcher list these in effect deps, so
  // a fresh arrow each render would re-subscribe (and re-report) every time.
  const handleStatus = useCallback(
    (s: { loading: boolean; truncated: boolean; roads: number; risk: number }) => setNetStatus(s),
    [],
  );
  const handleZoom = useCallback((z: number) => setZoom(z), []);
  const handleSelectSegment = useCallback((id: string) => setSelectedSegment(id), []);

  // geom is a Point for report-originated disruptions but a Polygon buffer
  // for map-click/manual ones (incidents.repository.js#createWith1KmBuffer)
  // — pointCoords(d.geom) returned null for every Polygon row, which is why
  // no disruption pin ever rendered here before. geom_centroid is always a
  // Point regardless of the source, so the marker always has somewhere to sit.
  const plottable = useMemo(
    () => disruptions.map((d) => ({ d, coords: pointCoords(d.geom_centroid) })).filter((x) => x.coords),
    [disruptions]
  );

  // The affected-area outline, drawn for every active disruption (not just
  // while the log dialog is open) — a Polygon when geom is the real buffer
  // shape, a Circle fallback for the rarer Point-only disruption (a report
  // with no buffer computed yet).
  const bufferShapes = useMemo(
    () =>
      disruptions
        .filter((d) => d.status === "active")
        .map((d) => ({ d, ring: polygonCoords(d.geom), point: pointCoords(d.geom_centroid) }))
        .filter((x) => x.ring || x.point),
    [disruptions],
  );

  const networkOn = active.has("roads") || active.has("risk");
  const tooFarOut = networkOn && zoom < NETWORK_MIN_ZOOM;

  return (
    <div ref={containerRef} className="glass-panel-light relative h-full w-full overflow-hidden rounded-2xl">
      <MapContainer
        center={NER_CENTER}
        zoom={7.5}
        minZoom={6}
        maxBounds={[[21.5, 88.0], [29.5, 97.5]]}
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
        <ZoomControls containerRef={containerRef} />
        <ZoomWatcher onZoom={handleZoom} />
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

        <NetworkLayers
          roadsEnabled={active.has("roads")}
          riskEnabled={active.has("risk")}
          zoom={zoom}
          onSelectSegment={handleSelectSegment}
          onStatus={handleStatus}
        />

        {active.has("hazards") &&
          bufferShapes.map(({ d, ring, point }) =>
            ring ? (
              <Polygon
                key={`buffer-${d.disruption_id}`}
                positions={ring}
                pathOptions={{
                  color: SEVERITY_COLOR[d.severity],
                  fillColor: SEVERITY_COLOR[d.severity],
                  fillOpacity: d.disruption_id === selectedId ? 0.28 : 0.14,
                  weight: d.disruption_id === selectedId ? 2.5 : 1.5,
                  dashArray: "5 5",
                }}
                eventHandlers={{ click: () => selectDisruption(d.disruption_id === selectedId ? null : d.disruption_id) }}
              />
            ) : (
              <Circle
                key={`buffer-${d.disruption_id}`}
                center={[point!.lat, point!.lon]}
                radius={1000}
                pathOptions={{
                  color: SEVERITY_COLOR[d.severity],
                  fillColor: SEVERITY_COLOR[d.severity],
                  fillOpacity: d.disruption_id === selectedId ? 0.28 : 0.14,
                  weight: d.disruption_id === selectedId ? 2.5 : 1.5,
                  dashArray: "5 5",
                }}
                eventHandlers={{ click: () => selectDisruption(d.disruption_id === selectedId ? null : d.disruption_id) }}
              />
            ),
          )}

        {active.has("hazards") &&
          plottable.map(({ d, coords }) => (
            <Marker
              key={d.disruption_id}
              position={[coords!.lat, coords!.lon]}
              icon={incidentIcon(d.severity, d.disruption_id === selectedId)}
              eventHandlers={{ click: () => selectDisruption(d.disruption_id === selectedId ? null : d.disruption_id) }}
            />
          ))}

        {active.has("dispatch") && <DispatchRouteLayer trips={activeTrips} />}
      </MapContainer>

      {/* Floating Zoom Guidance Toast */}
      {zoomToast && (
        <div className="pointer-events-none absolute bottom-8 left-1/2 -translate-x-1/2 z-[1500] rounded-full bg-neutral-900/90 px-4 py-2 text-xs font-medium text-white shadow-xl backdrop-blur-xs">
          {zoomToast}
        </div>
      )}

      {/* Log Disruption Modal Dialog */}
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

      <div className="pointer-events-none absolute inset-0">
        <div className="pointer-events-auto absolute left-4 top-4 z-[1000] flex flex-col gap-1.5">
          <div className="flex items-center gap-1 rounded-full bg-white/95 p-1 shadow-md ring-1 ring-neutral-200">
            <IconLayers className="ml-2 h-3.5 w-3.5 text-neutral-400" />
            {LAYERS.map((l) => (
              <button
                key={l.id}
                onClick={() => toggle(l.id)}
                className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors ${
                  active.has(l.id) ? "bg-teal-600 text-white" : "text-neutral-500 hover:text-neutral-800"
                }`}
              >
                {l.label}
              </button>
            ))}
            <span className="hidden md:inline-block ml-1 mr-2 rounded-full bg-neutral-100 px-2.5 py-1 text-[10px] text-neutral-500 font-normal">
              Right-click to report disruption
            </span>
          </div>

          {/* Honest status line: says when the layer is off because of zoom,
              still loading, or capped at the API's 5000-row limit. */}
          {networkOn && (
            <div className="max-w-[280px] rounded-xl bg-white/95 px-3 py-2 text-[10.5px] leading-relaxed text-neutral-500 shadow-md ring-1 ring-neutral-200">
              {tooFarOut ? (
                <span>Zoom in to load the road network.</span>
              ) : netStatus.loading ? (
                <span>Loading network…</span>
              ) : (
                <>
                  <span className="font-medium text-neutral-700">
                    {netStatus.roads} disrupted segment{netStatus.roads === 1 ? "" : "s"}
                  </span>
                  {active.has("risk") && <span> · {netStatus.risk} at risk</span>}
                  {netStatus.truncated && (
                    <span className="block text-amber-600">
                      Capped at the API&apos;s 5000-row limit — zoom in for full coverage.
                    </span>
                  )}
                </>
              )}
            </div>
          )}

          {active.has("roads") && !tooFarOut && (
            <div className="rounded-xl bg-white/95 px-3 py-2 shadow-md ring-1 ring-neutral-200">
              <ul className="flex flex-col gap-1">
                {(["soft_avoid", "heavy_avoid", "impassable"] as const).map((s) => (
                  <li key={s} className="flex items-center gap-1.5 text-[10.5px] text-neutral-600">
                    <span className="h-0.5 w-4 rounded-full" style={{ background: SEGMENT_STATUS_COLOR[s] }} />
                    {SEGMENT_STATUS_LABEL[s]}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Dispatch legend — one colour chip per active trip. */}
          {active.has("dispatch") && activeTrips.length > 0 && (
            <div className="rounded-xl bg-white/95 px-3 py-2 shadow-md ring-1 ring-neutral-200">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-400">Active dispatches</p>
              <ul className="flex flex-col gap-1">
                {activeTrips.map((t, i) => (
                  <li key={t.trip_id} className="flex items-center gap-1.5 text-[10.5px] text-neutral-700">
                    <span
                      className="h-1.5 w-4 shrink-0 rounded-full"
                      style={{ background: DISPATCH_COLORS[i % DISPATCH_COLORS.length] }}
                    />
                    <span className="font-medium">TR-{t.trip_id}</span>
                    {t.origin_name && (
                      <span className="truncate text-neutral-400">{t.origin_name} → {t.destination_name ?? "?"}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {selectedSegment && (
        <SegmentPanel segmentId={selectedSegment} onClose={() => setSelectedSegment(null)} />
      )}
    </div>
  );
}

/** Keeps the parent's zoom state in sync so the layer guards can react to it. */
function ZoomWatcher({ onZoom }: { onZoom: (z: number) => void }) {
  const map = useMap();
  useEffect(() => {
    const handler = () => onZoom(map.getZoom());
    map.on("zoomend", handler);
    return () => {
      map.off("zoomend", handler);
    };
  }, [map, onZoom]);
  return null;
}
