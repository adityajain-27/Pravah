"use client";

/**
 * The route the driver was actually dispatched on, drawn on a map.
 *
 * Three sources, in this order:
 *
 *  1. `trip.current_route_geom` — a live re-route written by
 *     incidents.service.js#updateTripReroute when a disruption sent this
 *     truck's live position to a new destination path. Always preferred
 *     when present: it's the road actually being driven right now, and a
 *     stale planned_route_geom would otherwise keep showing a path through
 *     the disruption that was just logged.
 *
 *  2. `trip.planned_route_geom` — what the server stored at assignment time.
 *     Free and instant, but it's often unusably coarse: the pgRouting fallback
 *     in deliveries.service.js#computeAndPersistRoute writes `geometry: null`
 *     on purpose (its output is a segment_id list, not a LineString), and when
 *     the server can't reach the router service at all the trip ends up with a
 *     handful of points for a 180 km journey. So a stored line is only trusted
 *     when it's detailed enough to be a real road shape — see MIN_STORED_PTS.
 *
 *  3. `fetchRoute()` against router.pravah-ner.tech, live from the browser.
 *     This is the same truck-aware service the route planner page uses. It
 *     matters that this call happens *here* and not on the server: the dev
 *     machine's Node resolver black-holes that hostname, while the browser
 *     resolves it fine — so the dashboard can draw a route the API cannot.
 *
 * If none are available it draws the straight origin→destination line and
 * says so, rather than pretending a road was found.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { fetchRoute } from "@/lib/api/router";
import { fetchTripReroutes, retryTripRoute } from "@/lib/api/dispatch";
import { lineCoords, type Trip, type TripReroute } from "@/lib/types/api";
import { useTripTrail } from "@/components/command/useTripTrail";
import { SimulationControl } from "@/components/command/SimulationControl";
import { num, timeAgo } from "@/lib/format";
import { IconClock, IconRoute, IconTriangleAlert, IconTruck } from "@/components/marketing/icons";

// Leaflet touches `window` on import, so it can't be server-rendered.
const RouteMapView = dynamic(
  () => import("@/components/command/RouteMapView").then((m) => m.RouteMapView),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center text-[12px] text-neutral-400">
        Loading map…
      </div>
    ),
  },
);

// A real NER road route comes back with thousands of points. Anything under
// this is a stub the server wrote when routing degraded, not a road shape.
const MIN_STORED_PTS = 25;

type RiskLabel = "LOW" | "MEDIUM" | "HIGH" | "UNKNOWN";

type RouteState = {
  geometry: [number, number][] | null;
  /** Where the line came from — shown to the officer, never guessed at. */
  source: "rerouted" | "stored" | "router" | "straight";
  distanceKm: number | null;
  durationH: number | null;
  risk: RiskLabel | null;
};

const RISK_STYLE: Record<RiskLabel, string> = {
  LOW: "text-emerald-600",
  MEDIUM: "text-amber-600",
  HIGH: "text-red-600",
  UNKNOWN: "text-neutral-400",
};

const SOURCE_NOTE: Record<RouteState["source"], string> = {
  rerouted: "Live re-route around a logged disruption.",
  stored: "Route stored on the trip at assignment.",
  router: "Live truck-aware route from the routing service.",
  straight: "No road route available — straight line between the two points.",
};

const fmtWhen = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Depart now";

export function TripRoutePanel({
  trip,
  onRouteRetried,
}: {
  trip: Trip;
  /** Called after a successful server-side retry — the parent's trip list
   *  needs to re-fetch so this trip's planned_route_geom (now finally
   *  persisted) actually reaches this component's props. */
  onRouteRetried?: () => void;
}) {
  const [route, setRoute] = useState<RouteState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  // Where the truck actually is/was, from GPS pings + live socket appends.
  // Independent of the routing above: the plan can be perfect and the trail
  // still tell you the driver diverted. trailRefetchKey is bumped after a
  // simulation reset — the server has deleted this trip's gps_pings rows,
  // but tripId itself hasn't changed, so without this the map would keep
  // showing the deleted trail until a full page reload.
  const [trailRefetchKey, setTrailRefetchKey] = useState(0);
  const trail = useTripTrail(trip.trip_id, trailRefetchKey);

  const origin = useMemo(
    () => (trip.origin ? { lat: trip.origin.lat, lon: trip.origin.lng } : null),
    [trip.origin],
  );
  const destination = useMemo(
    () => (trip.destination ? { lat: trip.destination.lat, lon: trip.destination.lng } : null),
    [trip.destination],
  );

  // Full reroute ledger for this trip, most recent first — the true
  // immediately-prior path for a trip rerouted more than once, since
  // trip.current_route_geom only ever holds the LATEST reroute (overwritten
  // in place on every reroute). Falls back to trip.planned_route_geom below
  // when no history row exists yet (a trip that was rerouted before this
  // feature shipped, or a fetch that hasn't resolved yet).
  const [reroutes, setReroutes] = useState<TripReroute[]>([]);
  useEffect(() => {
    let alive = true;
    fetchTripReroutes(trip.trip_id)
      .then((rows) => {
        if (alive) setReroutes(rows);
      })
      .catch(() => {
        // Best-effort — the map still works with just plannedGeometry.
      });
    return () => {
      alive = false;
    };
  }, [trip.trip_id]);

  const latestReroute = reroutes[0] ?? null;

  // Only meaningful once a reroute has actually replaced the plan — see the
  // prop comment below. Memoized on its real inputs, not route.source:
  // lineCoords() builds a brand-new array every call, and this component
  // re-renders on every GPS ping (via `trail` below), so an unmemoized call
  // here fed RouteMapView a "new" plannedGeometry array on every ping even
  // though the underlying route hadn't changed — which made RouteMapView's
  // own fitTo memo (keyed on this by reference) think the route changed and
  // re-fit the map, undoing any manual zoom/pan within about a second, on
  // any trip that had actually been rerouted.
  const plannedGeometryForReroute = useMemo(
    () => lineCoords(latestReroute?.previous_route_geom ?? trip.planned_route_geom),
    [latestReroute, trip.planned_route_geom],
  );

  const load = useCallback(async () => {
    setError(null);

    // A live re-route always wins over the original plan — it's what
    // updateTripReroute wrote after this trip's segments got hit by a
    // disruption, so the planned line would be showing a road that's no
    // longer the one being driven.
    const rerouted = lineCoords(trip.current_route_geom);
    if (rerouted && rerouted.length >= 2) {
      setRoute({
        // ST_Length of current_route_geom, not the stale planned distance —
        // trip.distance_km is always the ORIGINAL plan's length, which reads
        // wrong once a reroute has actually changed the path.
        geometry: rerouted,
        source: "rerouted",
        distanceKm: trip.current_distance_km,
        durationH: null,
        risk: null,
      });
      return;
    }

    const stored = lineCoords(trip.planned_route_geom);
    if (stored && stored.length >= MIN_STORED_PTS) {
      setRoute({
        geometry: stored,
        source: "stored",
        distanceKm: trip.distance_km,
        durationH: null,
        risk: null,
      });
      return;
    }

    if (!origin || !destination) {
      setRoute(null);
      setError("This trip has no origin/destination coordinates to route between.");
      return;
    }

    setLoading(true);
    try {
      const data = await fetchRoute(origin, destination, false);
      const r = data?.routes?.[0];
      const coords: [number, number][] | undefined = r?.geometry?.coordinates?.map(
        ([lon, lat]: [number, number]) => [lat, lon] as [number, number],
      );
      if (!coords || coords.length < 2) throw new Error("Routing service returned no geometry.");
      setRoute({
        geometry: coords,
        source: "router",
        distanceKm: r.distance != null ? Math.round(r.distance / 100) / 10 : trip.distance_km,
        durationH: r.duration != null ? Math.round(r.duration / 360) / 10 : null,
        risk: (r.risk_summary?.risk_label as RiskLabel) ?? null,
      });
    } catch (e) {
      // Degrade to the straight line rather than an empty map — but label it,
      // so nobody reads it as a drivable route.
      setRoute({
        geometry: null,
        source: "straight",
        distanceKm: trip.distance_km,
        durationH: null,
        risk: null,
      });
      setError(e instanceof Error ? e.message : "Could not reach the routing service.");
    } finally {
      setLoading(false);
    }
  }, [trip.current_route_geom, trip.planned_route_geom, trip.distance_km, trip.current_distance_km, origin, destination]);

  // Kicked off a microtask late, not in the effect body: load() writes state on
  // its first line, and doing that synchronously inside an effect cascades a
  // render (react-hooks/set-state-in-effect).
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  // Trip has no persisted route at all — router/ and the pgRouting fallback
  // both failed at creation time (e.g. a network hiccup plus the fallback's
  // own road_nodes import gap). The map still draws SOMETHING via the
  // browser-side fetchRoute() fallback above, but nothing was ever written
  // server-side, so Start sim / Re-route have no geometry to act on.
  const hasNoStoredRoute = !trip.planned_route_geom && !trip.current_route_geom;

  const retryRoute = async () => {
    setRetrying(true);
    setError(null);
    try {
      await retryTripRoute(trip.trip_id);
      onRouteRetried?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Route retry failed.");
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="glass-panel-light flex flex-col overflow-hidden rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200/70 px-4 py-3">
        <div className="min-w-0">
          <h3 className="truncate text-[13.5px] font-semibold text-neutral-900">
            {trip.origin_name ?? "Origin"} → {trip.destination_name ?? "Destination"}
          </h3>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-400">
            <span>TR-{trip.trip_id}</span>
            <span className="flex items-center gap-1">
              <IconTruck className="h-3 w-3" /> {trip.vehicle?.reg_no ?? "—"}
            </span>
            <span>{trip.driver?.name ?? "—"}</span>
            <span className="flex items-center gap-1">
              <IconClock className="h-3 w-3" /> {fmtWhen(trip.scheduled_departure_at)}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SimulationControl
            tripId={trip.trip_id}
            onReset={() => setTrailRefetchKey((k) => k + 1)}
          />
          {hasNoStoredRoute && (
            <button
              onClick={retryRoute}
              disabled={retrying}
              className="flex items-center gap-1.5 rounded-full bg-amber-600 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <IconRoute className="h-3.5 w-3.5" />
              {retrying ? "Retrying…" : "Retry route"}
            </button>
          )}
          <button
            onClick={load}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-medium text-neutral-500 ring-1 ring-neutral-200 hover:text-neutral-900 disabled:opacity-50"
          >
            <IconRoute className="h-3.5 w-3.5" />
            {loading ? "Routing…" : "Re-route"}
          </button>
        </div>
      </div>

      <div className="h-[320px] w-full">
        <RouteMapView
          origin={origin}
          destination={destination}
          geometry={route?.geometry ?? null}
          // Only meaningful once a reroute has actually replaced the plan —
          // otherwise route.geometry IS the plan and there's nothing to compare.
          plannedGeometry={route?.source === "rerouted" ? plannedGeometryForReroute : null}
          trail={trail.points.length >= 2 ? trail.points : null}
          routeInfo={
            route
              ? {
                  label: `${trip.origin_name ?? "Origin"} → ${trip.destination_name ?? "Destination"}`,
                  distanceKm: route.distanceKm,
                  durationH: route.durationH,
                  // Only meaningful for the "rerouted" source — otherwise
                  // there's no reroute row to compare against.
                  previousDistanceKm: route.source === "rerouted" ? latestReroute?.previous_distance_km ?? null : null,
                  distanceDeltaKm:
                    route.source === "rerouted" && latestReroute?.previous_distance_km != null && latestReroute?.new_distance_km != null
                      ? Math.round((latestReroute.new_distance_km - latestReroute.previous_distance_km) * 10) / 10
                      : null,
                  durationDeltaH:
                    route.source === "rerouted" && latestReroute?.previous_duration_s != null && latestReroute?.new_duration_s != null
                      ? Math.round(((latestReroute.new_duration_s - latestReroute.previous_duration_s) / 3600) * 10) / 10
                      : null,
                  reason: route.source === "rerouted" ? latestReroute?.reason ?? null : null,
                }
              : null
          }
          truckInfo={{
            regNo: trip.vehicle?.reg_no ?? null,
            driverName: trip.driver?.name ?? null,
            vehicleType: trip.vehicle?.type ?? null,
            gvwTonnes: num(trip.vehicle?.gvw_tonnes),
            heightM: num(trip.vehicle?.height_m),
            widthM: num(trip.vehicle?.width_m),
            speedKmh: trail.lastSpeedKmh,
            lastPingAt: trail.lastPingAt,
          }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 text-[12px] text-neutral-500">
        <span>
          <span className="font-semibold text-neutral-900">
            {route?.distanceKm != null ? `${route.distanceKm} km` : "—"}
          </span>{" "}
          distance
        </span>
        <span>
          <span className="font-semibold text-neutral-900">
            {route?.durationH != null ? `${route.durationH} h` : "—"}
          </span>{" "}
          drive time
        </span>
        {route?.risk && (
          <span className="flex items-center gap-1">
            <IconTriangleAlert className="h-3.5 w-3.5" />
            <span className={`font-semibold ${RISK_STYLE[route.risk]}`}>{route.risk}</span> risk
          </span>
        )}
        {route?.geometry && <span>{route.geometry.length.toLocaleString("en-IN")} pts</span>}

        {/* GPS trail, kept visually distinct from the planned route's stats —
            this is observed movement, not a plan. */}
        {trail.points.length > 0 && (
          <span className="flex items-center gap-1.5 border-l border-neutral-200 pl-4">
            <span className="h-0.5 w-4 shrink-0 rounded-full bg-blue-700" />
            <span className="font-semibold text-neutral-900">{trail.points.length}</span> GPS pings
            {trail.lastPingAt && <span className="text-neutral-400">· last {timeAgo(trail.lastPingAt)}</span>}
            {trail.lastSpeedKmh != null && (
              <span className="text-neutral-400">· {Math.round(trail.lastSpeedKmh)} km/h</span>
            )}
          </span>
        )}
      </div>

      <p className="border-t border-neutral-200/70 px-4 py-2.5 text-[11.5px] text-neutral-400">
        {loading
          ? "Asking the routing service for this trip's road route…"
          : route
            ? SOURCE_NOTE[route.source]
            : "No route to draw."}
        {trail.points.length >= 2 && (
          <span className="ml-1 text-blue-700">Dashed line is the driver&apos;s actual GPS trail.</span>
        )}
        {error && <span className="ml-1 text-red-600">{error}</span>}
      </p>
    </div>
  );
}
