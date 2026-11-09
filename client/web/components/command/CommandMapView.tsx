"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, Polyline, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useDashboardStore } from "@/store/dashboardStore";
import { lineCoords, type GeoJsonGeometry, type RiskHeatmapCell, type RiskHorizon, type RiskType } from "@/lib/types/api";
import { useNetworkLayers } from "@/components/command/useNetworkLayers";
import { SegmentPanel } from "@/components/command/SegmentPanel";
import { SEGMENT_STATUS_COLOR, riskColor } from "@/lib/format";
import { IconLayers, IconMinus, IconPlus, IconLocate, IconMaximize, IconMinimize } from "@/components/marketing/icons";
import { useActiveTrips } from "@/components/command/useActiveTrips";
import { useTripTrail } from "@/components/command/useTripTrail";
import { fetchTripReroutes } from "@/lib/api/dispatch";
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
const NETWORK_MIN_ZOOM = 8;
const MAX_ROADS = 1500;
const MAX_RISK = 1200;


import { fetchRoute } from "@/lib/api/router";
import "./map/map.css";
import { AlertLayer, DisruptionLayer, DistrictLayer, RadarLayer, ReportLayer, WeatherLayer } from "./map/layers";
import {
  BasemapLayer, LAYER_META, LENSES, Legend, LayerMenu, LensBar, RadarBar, RiskBar, WeatherCard, resolveBasemap,
  type LayerId, type Lens,
} from "./map/controls";
import { useDistricts, useRadar, useWeather } from "./map/useMapData";
import { truckBadge } from "./map/icons";
import type { BasemapId } from "./map/basemaps";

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
  return truckBadge(color);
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

/**
 * A trip's live re-route history, fetched once per trip when it has a
 * current_route_geom to compare against — the fleet map otherwise has no
 * way to draw the "before" line, since Trip.current_route_geom itself only
 * ever holds the LATEST reroute (overwritten in place on every reroute).
 */
function useLatestReroute(tripId: number, enabled: boolean) {
  const [reroute, setReroute] = useState<{
    previous_route_geom: GeoJsonGeometry | null;
    previous_distance_km: number | null;
    new_distance_km: number | null;
    reason: string | null;
  } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetchTripReroutes(tripId)
      .then((rows) => {
        if (alive) setReroute(rows[0] ?? null);
      })
      .catch(() => {
        // Best-effort — the map still works with just the current route.
      });
    return () => {
      alive = false;
    };
  }, [tripId, enabled]);

  // Derived rather than reset via a synchronous setState above — `enabled`
  // flipping back to false (a trip's route reverting to non-rerouted on a
  // refresh) should hide the stale previous-route data immediately without
  // an extra render-triggering effect.
  return enabled ? reroute : null;
}

function DispatchTripLine({
  trip,
  color,
  onRouteReady,
}: {
  trip: Trip;
  color: string;
  onRouteReady?: (coords: [number, number][]) => void;
}) {
  const [positions, setPositions] = useState<[number, number][] | null>(null);
  const [isDashed, setIsDashed] = useState(false);
  const [isRerouted, setIsRerouted] = useState(false);

  useEffect(() => {
    let alive = true;
    async function load() {
      // A live re-route always wins over the original plan — same
      // precedence TripRoutePanel.tsx's load() uses. Without this, a
      // rerouted truck's fleet-map line kept showing its stale original
      // plan straight through the disruption that had just moved it.
      const rerouted = lineCoords(trip.current_route_geom);
      if (rerouted && rerouted.length >= 2) {
        if (alive) { setPositions(rerouted); setIsDashed(false); setIsRerouted(true); onRouteReady?.(rerouted); }
        return;
      }

      const stored = lineCoords(trip.planned_route_geom);
      if (stored && stored.length >= 25) { // MIN_STORED_PTS
        if (alive) { setPositions(stored); setIsDashed(false); setIsRerouted(false); onRouteReady?.(stored); }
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
          if (alive) { setPositions(coords); setIsDashed(false); setIsRerouted(false); onRouteReady?.(coords); }
          return;
        }
      } catch (e) {
        // Fallback to straight line
      }

      if (alive) {
        const fallback: [number, number][] = [[trip.origin.lat, trip.origin.lng], [trip.destination.lat, trip.destination.lng]];
        setPositions(fallback);
        setIsDashed(true);
        setIsRerouted(false);
        onRouteReady?.(fallback);
      }
    }
    load();
    return () => { alive = false; };
    // onRouteReady is called imperatively above, not tracked reactively — it's
    // recreated every parent render and isn't meant to re-trigger this fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip]);

  // Only fetched once this trip's CURRENT line is actually the post-reroute
  // path — a trip still on its original plan has nothing to compare against.
  const reroute = useLatestReroute(trip.trip_id, isRerouted);
  const previousPositions = reroute ? lineCoords(reroute.previous_route_geom) : null;
  const showPrevious = previousPositions && previousPositions.length >= 2;

  const label = `TR-${trip.trip_id}`;

  return (
    <>
      {/* The pre-reroute path, muted and dashed behind the current one —
          same styling RouteMapView.tsx uses on the per-trip Dispatch panel,
          kept visually consistent across both maps. */}
      {showPrevious && (
        <Polyline
          positions={previousPositions!}
          pathOptions={{ color: "#94a3b8", weight: 3, opacity: 0.7, dashArray: "2 6" }}
        >
          <Popup>
            <div className="text-[12px]">
              <p className="font-semibold text-neutral-900">{label} · previous route</p>
              <p className="mt-1 text-neutral-600">
                {reroute!.previous_distance_km != null ? `${reroute!.previous_distance_km} km` : "Distance unknown"}
              </p>
            </div>
          </Popup>
        </Polyline>
      )}

      {positions && positions.length >= 2 && (
        <Polyline
          positions={positions}
          pathOptions={{
            color,
            weight: 3.5,
            opacity: 0.85,
            dashArray: isDashed ? "6 5" : undefined,
          }}
        >
          <Popup>
            <div className="text-[12px]">
              <p className="font-semibold text-neutral-900">{label}</p>
              <p className="mt-1 text-neutral-600">
                {trip.origin_name ?? "Origin"} → {trip.destination_name ?? "Destination"}
              </p>
              {isRerouted && reroute && (
                <>
                  {reroute.previous_distance_km != null && reroute.new_distance_km != null && (
                    <p className="mt-1 text-neutral-600">
                      {reroute.new_distance_km - reroute.previous_distance_km >= 0 ? "+" : ""}
                      {Math.round((reroute.new_distance_km - reroute.previous_distance_km) * 10) / 10} km vs. previous route
                    </p>
                  )}
                  {reroute.reason && (
                    <p className="mt-1.5 border-t border-neutral-100 pt-1.5 text-neutral-500">{reroute.reason}</p>
                  )}
                </>
              )}
            </div>
          </Popup>
        </Polyline>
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
function DispatchRouteLayer({
  trips,
  onRouteReady,
}: {
  trips: Trip[];
  onRouteReady: (tripId: number, coords: [number, number][]) => void;
}) {
  return (
    <>
      {trips.map((t, i) => {
        const color = DISPATCH_COLORS[i % DISPATCH_COLORS.length];
        return (
          <Fragment key={`dispatch-${t.trip_id}`}>
            <DispatchTripLine trip={t} color={color} onRouteReady={(coords) => onRouteReady(t.trip_id, coords)} />
            <LiveTruckLayer trip={t} color={color} />
          </Fragment>
        );
      })}
    </>
  );
}

/** Flies the map to fit a trip's route (falling back to its origin point if
 * the route hasn't resolved yet) when a dispatch list item is clicked. */
function FlyToFocusedTrip({
  focused,
  trips,
  routeCache,
}: {
  /** seq bumps on every click, even re-clicking the same trip — keyed by
   *  object identity below so re-selecting the same trip still re-flies
   *  instead of the effect bailing out on an unchanged tripId. */
  focused: { tripId: number; seq: number } | null;
  trips: Trip[];
  routeCache: Record<number, [number, number][]>;
}) {
  const map = useMap();
  useEffect(() => {
    if (focused == null) return;
    const coords = routeCache[focused.tripId];
    if (coords && coords.length > 0) {
      map.flyToBounds(L.latLngBounds(coords), { padding: [40, 40] });
      return;
    }
    const trip = trips.find((t) => t.trip_id === focused.tripId);
    if (trip?.origin) {
      map.flyTo([trip.origin.lat, trip.origin.lng], 11);
    }
    // trips is re-fetched on a poll timer — re-running this on every poll tick
    // would re-fly the map while the user is looking at something else.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, routeCache, map]);
  return null;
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
 * Only segments that HAVE a segment_state row are drawn: most of the network
 * has no row at all, and painting 5000 "open" lines buries the ones that matter.
 */
function riskPin(p: number) {
  const c = riskColor(p);
  return L.divIcon({
    className: "",
    iconSize: [38, 22],
    iconAnchor: [19, 11],
    html: `<div style="display:flex;align-items:center;justify-content:center;height:22px;border-radius:999px;background:#fff;border:2px solid ${c};color:#0f172a;font:700 11px/1 inherit;box-shadow:0 2px 8px rgba(15,23,42,.25)">${Math.round(p * 100)}%</div>`,
  });
}

function NetworkLayers({
  roadsEnabled, riskEnabled, riskHorizon, riskType, zoom, onSelectSegment, onStatus,
}: {
  roadsEnabled: boolean;
  riskEnabled: boolean;
  riskHorizon: RiskHorizon;
  riskType: RiskType | undefined;
  zoom: number;
  onSelectSegment: (id: string) => void;
  onStatus: (s: { loading: boolean; truncated: boolean; roads: number; risk: number }) => void;
}) {
  const enabled = zoom >= NETWORK_MIN_ZOOM;
  const { segments, risk, loading, truncated } = useNetworkLayers({
    roadsEnabled: roadsEnabled && enabled,
    riskEnabled: riskEnabled && enabled,
    riskHorizon,
    riskType,
  });

  // Painting thousands of polylines is what made the map hang. Cap what is
  // drawn to the most important few (impassable first, highest risk first);
  // the rest are noise at this zoom anyway.
  const roadLines = useMemo(
    () =>
      segments
        .filter((s) => s.status && s.status !== "open")
        .sort((a, b) => Number(b.status === "impassable") - Number(a.status === "impassable"))
        .slice(0, MAX_ROADS)
        .map((s) => ({ s, coords: lineCoords(s.geom) }))
        .filter((x) => x.coords),
    [segments],
  );

  // One cell per segment (the worst across risk types) so overlapping
  // landslide/flood/congestion rows don't stack into a muddy line.
  const riskLines = useMemo(() => {
    const best = new Map<string, RiskHeatmapCell>();
    for (const c of risk) {
      if (c.probability < 0.2) continue;
      const k = String(c.segment_id);
      const cur = best.get(k);
      if (!cur || c.probability > cur.probability) best.set(k, c);
    }
    return [...best.values()]
      .sort((a, b) => b.probability - a.probability)
      .slice(0, MAX_RISK)
      .map((c) => ({ c, coords: lineCoords(c.geom) }))
      .filter((x): x is { c: RiskHeatmapCell; coords: [number, number][] } => !!x.coords && x.coords.length > 1);
  }, [risk]);

  const hotspots = useMemo(
    () =>
      [...riskLines]
        .sort((a, b) => b.c.probability - a.c.probability)
        .slice(0, 8)
        .map(({ c, coords }) => ({ c, mid: coords[Math.floor(coords.length / 2)] })),
    [riskLines],
  );

  useEffect(() => {
    onStatus({ loading, truncated, roads: roadLines.length, risk: riskLines.length });
  }, [onStatus, loading, truncated, roadLines.length, riskLines.length]);

  // Memoised so unrelated parent renders (zoom state, status box) don't
  // rebuild every polyline element.
  const riskEls = useMemo(
    () =>
      riskLines.map(({ c, coords }) => (
        <Polyline
          key={`risk-${c.segment_id}`}
          positions={coords}
          pathOptions={{ color: riskColor(c.probability), weight: 8, opacity: 0.4, lineCap: "round" }}
          eventHandlers={{ click: () => onSelectSegment(String(c.segment_id)) }}
        />
      )),
    [riskLines, onSelectSegment],
  );
  const roadEls = useMemo(
    () =>
      roadLines.map(({ s, coords }) => (
        <Polyline
          key={`road-${s.segment_id}`}
          positions={coords!}
          pathOptions={{
            color: SEGMENT_STATUS_COLOR[s.status!],
            weight: s.status === "impassable" ? 5 : 4,
            opacity: 0.9,
            dashArray: s.status === "impassable" ? "6 5" : undefined,
          }}
          eventHandlers={{ click: () => onSelectSegment(s.segment_id) }}
        />
      )),
    [roadLines, onSelectSegment],
  );

  return (
    <>
      {riskEnabled && enabled && riskEls}
      {roadsEnabled && enabled && roadEls}

      {riskEnabled &&
        enabled &&
        hotspots.map(({ c, mid }) => (
          <Marker
            key={`hot-${c.segment_id}`}
            position={mid}
            icon={riskPin(c.probability)}
            zIndexOffset={600}
            eventHandlers={{ click: () => onSelectSegment(String(c.segment_id)) }}
          />
        ))}
    </>
  );
}

/** Pans/zooms to a point on request (weather card, alert → disruption). */
function FlyTo({ target }: { target: { lat: number; lon: number; seq: number; zoom?: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lon], target.zoom ?? Math.max(map.getZoom(), 9), { duration: 0.8 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  return null;
}

export function CommandMapView() {
  const disruptions = useDashboardStore((s) => s.disruptions);
  const alerts = useDashboardStore((s) => s.alerts);
  const fieldReports = useDashboardStore((s) => s.fieldReports);
  const selectedId = useDashboardStore((s) => s.selectedDisruptionId);
  const selectDisruption = useDashboardStore((s) => s.selectDisruption);

  const activeTrips = useActiveTrips();

  const containerRef = useRef<HTMLDivElement>(null);
  const [lens, setLens] = useState<Lens>("ops");
  const [active, setActive] = useState<Set<LayerId>>(() => new Set(LENSES[0].layers));
  const [basemapId, setBasemapId] = useState<BasemapId>("auto");
  const [riskHorizon, setRiskHorizon] = useState<RiskHorizon>("24h");
  const [riskType, setRiskType] = useState<RiskType | undefined>(undefined);
  const [zoom, setZoom] = useState(7.5);
  const [selectedSegment, setSelectedSegment] = useState<string | null>(null);
  const [netStatus, setNetStatus] = useState({ loading: false, truncated: false, roads: 0, risk: 0 });
  const [panelsHidden, setPanelsHidden] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lon: number; seq: number; zoom?: number } | null>(null);
  const [focused, setFocused] = useState<{ tripId: number; seq: number } | null>(null);
  const [routeCache, setRouteCache] = useState<Record<number, [number, number][]>>({});
  const handleRouteReady = useCallback((tripId: number, coords: [number, number][]) => {
    setRouteCache((prev) => ({ ...prev, [tripId]: coords }));
  }, []);

  const needDistricts = active.has("districts") || active.has("weather");
  const districts = useDistricts(needDistricts);
  const weather = useWeather(active.has("weather"), districts.placed);
  const radar = useRadar(active.has("radar"));

  const switchLens = (l: Lens) => {
    setLens(l);
    setActive(new Set(LENSES.find((x) => x.id === l)!.layers));
  };
  const toggle = (l: LayerId) =>
    setActive((prev) => {
      const next = new Set(prev);
      if (next.has(l)) next.delete(l);
      else next.add(l);
      return next;
    });

  const handleStatus = useCallback((s: { loading: boolean; truncated: boolean; roads: number; risk: number }) => setNetStatus(s), []);
  const handleZoom = useCallback((z: number) => setZoom(z), []);
  const handleSelectSegment = useCallback((id: string) => setSelectedSegment(id), []);
  const fly = useCallback((lat: number, lon: number, zoom?: number) => setFlyTarget((p) => ({ lat, lon, zoom, seq: (p?.seq ?? 0) + 1 })), []);

  // Auto basemap follows day/night at the stations we actually have data for.
  const isDay = useMemo(() => {
    if (weather.weather.length === 0) return null;
    return weather.weather.filter((w) => w.isDay).length >= weather.weather.length / 2;
  }, [weather.weather]);
  const basemap = resolveBasemap(basemapId, isDay);
  const dark = basemap.dark;

  const openDisruption = useCallback(
    (id: number) => {
      selectDisruption(id);
      const d = disruptions.find((x) => x.disruption_id === id);
      const c = d?.geom_centroid?.type === "Point" ? (d.geom_centroid.coordinates as number[]) : null;
      if (c) fly(c[1], c[0]);
    },
    [disruptions, selectDisruption, fly],
  );

  const networkOn = active.has("roads") || active.has("risk");
  const tooFarOut = networkOn && zoom < NETWORK_MIN_ZOOM;

  const counts: Partial<Record<LayerId, number | null>> = {
    hazards: disruptions.filter((d) => d.status !== "resolved").length,
    reports: fieldReports.filter((r) => r.lat != null).length,
    alerts: alerts.length,
    dispatch: activeTrips.length,
    districts: districts.placed.length || null,
    weather: weather.weather.length || null,
  };

  const updated = weather.updatedAt ?? districts.updatedAt;

  return (
    <div ref={containerRef} data-lenis-prevent className="ix-surface relative h-full w-full overflow-hidden rounded-2xl">
      <MapContainer
        center={NER_CENTER}
        zoom={7.5}
        minZoom={6}
        maxBounds={[[21.5, 88.0], [29.5, 97.5]]}
        maxBoundsViscosity={1.0}
        zoomControl={false}
        preferCanvas
        scrollWheelZoom={false}
        className="h-full w-full"
        style={{ background: dark ? "#0b1412" : "#eaf1ec" }}
      >
        <BasemapLayer basemap={basemap} />
        <ZoomControls containerRef={containerRef} />
        <ZoomWatcher onZoom={handleZoom} />
        <WheelGuard />
        <FlyTo target={flyTarget} />

        {active.has("radar") && <RadarLayer radar={radar} />}

        <NetworkLayers
          roadsEnabled={active.has("roads")}
          riskEnabled={active.has("risk")}
          riskHorizon={riskHorizon}
          riskType={riskType}
          zoom={zoom}
          onSelectSegment={handleSelectSegment}
          onStatus={handleStatus}
        />

        {active.has("districts") && <DistrictLayer districts={districts.placed} />}
        {active.has("weather") && <WeatherLayer districts={districts.placed} byId={weather.byId} />}
        {active.has("hazards") && <DisruptionLayer disruptions={disruptions} selectedId={selectedId} onSelect={selectDisruption} showBuffers />}
        {active.has("alerts") && <AlertLayer alerts={alerts} onOpenDisruption={openDisruption} />}
        {active.has("reports") && <ReportLayer reports={fieldReports} />}

        {active.has("dispatch") && <DispatchRouteLayer trips={activeTrips} onRouteReady={handleRouteReady} />}
        <FlyToFocusedTrip focused={focused} trips={activeTrips} routeCache={routeCache} />
      </MapContainer>

      <div className="pointer-events-none absolute inset-0 z-[1000]">
        <div className="pointer-events-auto absolute left-3 top-3 flex max-w-[calc(100%-5rem)] flex-col items-start gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <LensBar lens={lens} onLens={switchLens} />
            <LayerMenu
              active={active}
              counts={counts}
              onToggle={toggle}
              basemapId={basemapId}
              onBasemap={setBasemapId}
              autoIsNight={isDay === false}
            />
            <button
              onClick={() => setPanelsHidden((p) => !p)}
              aria-pressed={panelsHidden}
              title={panelsHidden ? "Show panels" : "Hide panels"}
              className="flex h-9 w-9 items-center justify-center rounded-2xl bg-white/95 text-neutral-500 shadow-lg ring-1 ring-neutral-200/80 hover:text-neutral-900"
            >
              <IconLayers className="h-4 w-4" />
            </button>
          </div>

          {!panelsHidden && active.has("risk") && <RiskBar horizon={riskHorizon} onHorizon={setRiskHorizon} type={riskType} onType={setRiskType} />}

          {!panelsHidden && active.has("weather") && (
            <WeatherCard
              weather={weather.weather}
              districts={districts.placed}
              status={{ loading: weather.loading, error: weather.error, pointCount: weather.pointCount }}
              onFly={fly}
            />
          )}

          {!panelsHidden && networkOn && (
            <div className="max-w-[260px] rounded-xl bg-white/95 px-3 py-2 text-[10.5px] leading-relaxed text-neutral-500 shadow-md ring-1 ring-neutral-200">
              {tooFarOut ? (
                <span>
                  Zoom in to load the {active.has("risk") ? "risk forecast" : "road network"}.{" "}
                  <button className="font-semibold text-teal-700 underline" onClick={() => fly(NER_CENTER[0], NER_CENTER[1], NETWORK_MIN_ZOOM)}>Zoom to network</button>
                </span>
              ) : netStatus.loading ? (
                <span>Loading network…</span>
              ) : (
                <>
                  {active.has("roads") && (
                    <span className="font-medium text-neutral-700">
                      {netStatus.roads} disrupted segment{netStatus.roads === 1 ? "" : "s"}
                    </span>
                  )}
                  {active.has("risk") && <span>{active.has("roads") ? " · " : ""}{netStatus.risk} at risk ({riskHorizon})</span>}
                  {netStatus.truncated && <span className="block text-neutral-400">Dense area: showing the highest-risk segments.</span>}
                </>
              )}
            </div>
          )}

          {active.has("dispatch") && activeTrips.length > 0 && !panelsHidden && (
            <div className="max-h-[32vh] w-[220px] overflow-y-auto overscroll-contain rounded-xl bg-white/95 px-3 py-2 shadow-md ring-1 ring-neutral-200">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-400">Active dispatches</p>
              <ul className="flex flex-col gap-1">
                {activeTrips.map((t, i) => (
                  <li key={t.trip_id}>
                    <button
                      onClick={() => setFocused((prev) => ({ tripId: t.trip_id, seq: (prev?.seq ?? 0) + 1 }))}
                      className={`flex w-full items-center gap-1.5 rounded-md px-1 py-0.5 text-left text-[10.5px] text-neutral-700 hover:bg-neutral-100 ${focused?.tripId === t.trip_id ? "bg-teal-50 ring-1 ring-teal-200" : ""}`}
                    >
                      <span className="h-1.5 w-4 shrink-0 rounded-full" style={{ background: DISPATCH_COLORS[i % DISPATCH_COLORS.length] }} />
                      <span className="shrink-0 whitespace-nowrap font-medium">TR-{t.trip_id}</span>
                      {t.origin_name && <span className="truncate text-neutral-400">{t.origin_name} → {t.destination_name ?? "?"}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* bottom-left: legend; bottom-centre: radar; bottom-right: status */}
        {!panelsHidden && (
          <div className="pointer-events-auto absolute bottom-3 left-3 flex flex-col items-start gap-1.5">
            {legendOpen && <Legend lens={lens} active={active} />}
            <button
              onClick={() => setLegendOpen((o) => !o)}
              aria-expanded={legendOpen}
              className="rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-neutral-600 shadow-md ring-1 ring-neutral-200/80 hover:text-neutral-900"
            >
              {legendOpen ? "Hide key" : "Key"}
            </button>
          </div>
        )}
        {active.has("radar") && (
          <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 max-[900px]:bottom-[4.5rem]">
            <RadarBar radar={radar} />
          </div>
        )}
        <div className={`pointer-events-none absolute bottom-3 right-3 items-center ${active.has("radar") ? "hidden" : "flex"}`}><div className="flex items-center gap-1.5 rounded-full bg-neutral-900/80 px-2.5 py-1 text-[10px] font-medium text-white/85 backdrop-blur">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          {LENSES.find((l) => l.id === lens)!.label} · {[...active].filter((a) => a !== "radar").map((a) => LAYER_META[a].label).slice(0, 2).join(", ")}
          {updated ? ` · ${new Date(updated).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
        </div></div>
      </div>

      {selectedSegment && <SegmentPanel segmentId={selectedSegment} onClose={() => setSelectedSegment(null)} />}
    </div>
  );
}

/**
 * Wheel-zoom only while the map is "armed" (clicked / dragged). Otherwise the
 * wheel scrolls the page, so the map no longer traps the scroll when the
 * pointer drifts over it. The +/- buttons always work.
 */
function WheelGuard() {
  const map = useMap();
  const [hint, setHint] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const el = map.getContainer();
    const arm = () => map.scrollWheelZoom.enable();
    const disarm = () => map.scrollWheelZoom.disable();
    const onWheel = (e: WheelEvent) => {
      if (map.scrollWheelZoom.enabled() || e.ctrlKey || e.metaKey) return;
      setHint(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setHint(false), 1600);
    };
    el.addEventListener("pointerdown", arm);
    el.addEventListener("mouseleave", disarm);
    el.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      el.removeEventListener("pointerdown", arm);
      el.removeEventListener("mouseleave", disarm);
      el.removeEventListener("wheel", onWheel);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [map]);

  return hint ? (
    <div className="pointer-events-none absolute bottom-14 left-1/2 z-[1200] -translate-x-1/2 rounded-full bg-neutral-900/90 px-3.5 py-1.5 text-[12px] font-semibold text-white shadow-lg">
      Click the map to zoom with scroll
    </div>
  ) : null;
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