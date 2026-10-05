"use client";

// Compact route map for /my-trip. Loaded with next/dynamic from MyTripView.

import { useMemo, useState } from "react";
import { MapCanvas, MapLegend, RerouteOverlay, SegmentLayer, TruckMarker, useSegments, useTripTrack } from "@/components/map";
import { FitPath, PointPin } from "@/components/logistics/MapParts";
import { StatusGlyph } from "@/components/ui/status-badge";
import { SEGMENT_STATUSES, type SegmentStatus } from "@/components/ui/status-meta";
import type { TripDetail } from "@/lib/api/logistics";
import { lineCoords, pointCoords, type Bbox } from "@/lib/geo";
import { useT } from "@/lib/i18n";
import type { GeoJsonGeometry, TripReroute } from "@/lib/types/api";

function parseGeom(g: GeoJsonGeometry | string | null | undefined): GeoJsonGeometry | null {
  if (!g) return null;
  if (typeof g !== "string") return g;
  try {
    return JSON.parse(g) as GeoJsonGeometry;
  } catch {
    return null;
  }
}

export default function TripMap({ trip, reroutes }: { trip: TripDetail; reroutes: TripReroute[] }) {
  const t = useT("driver");
  const c = useT("common");
  const [view, setView] = useState<{ bbox: Bbox; zoom: number } | null>(null);
  const [mountedAt] = useState(() => Date.now());

  const live = trip.status !== "delivered" ? trip.trip_id : null;
  const track = useTripTrack(live);
  const segs = useSegments(view?.bbox ?? null, view?.zoom ?? 7);

  const planned = useMemo(() => lineCoords(trip.planned_route_geom), [trip.planned_route_geom]);
  const current = useMemo(() => lineCoords(trip.current_route_geom), [trip.current_route_geom]);
  const latest = reroutes[0] ?? null;
  const paths = useMemo(() => {
    if (current) return { old: (latest && lineCoords(latest.previous_route_geom)) || planned, fresh: current };
    return { old: null, fresh: planned };
  }, [current, latest, planned]);

  const seedPc = pointCoords(parseGeom(trip.latest_gps_ping?.geom));
  const seedTs = trip.latest_gps_ping ? Date.parse(trip.latest_gps_ping.ts) : null;
  const position = track.position ?? (seedPc ? ([seedPc.lat, seedPc.lon] as [number, number]) : null);
  const stale = track.position ? track.stale : seedTs ? mountedAt - seedTs > 120_000 : false;

  const fit = [paths.old, paths.fresh].filter((p): p is [number, number][] => !!p);
  if (fit.length === 0 && trip.origin && trip.destination) {
    fit.push([
      [trip.origin.lat, trip.origin.lng],
      [trip.destination.lat, trip.destination.lng],
    ]);
  }

  const counts = useMemo(() => {
    const m: Record<SegmentStatus, number> = { open: 0, soft_avoid: 0, heavy_avoid: 0, impassable: 0 };
    for (const s of segs.segments) if (s.status) m[s.status] += 1;
    return m;
  }, [segs.segments]);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative h-[45vh] min-h-72 overflow-hidden rounded-panel border border-line">
        <MapCanvas onMoveEnd={(bbox, zoom) => setView({ bbox, zoom })}>
          <SegmentLayer segments={segs.segments} />
          <RerouteOverlay oldPath={paths.old} newPath={paths.fresh} />
          {fit.length > 0 ? <FitPath paths={fit} token={`${trip.trip_id}:${current ? 1 : 0}:${planned ? 1 : 0}:${latest?.reroute_id ?? 0}`} /> : null}
          {trip.origin ? <PointPin position={[trip.origin.lat, trip.origin.lng]} letter="A" label={trip.origin_name ?? t("trip.from")} /> : null}
          {trip.destination ? <PointPin position={[trip.destination.lat, trip.destination.lng]} letter="B" label={trip.destination_name ?? t("trip.to")} /> : null}
          <TruckMarker tripId={trip.trip_id} position={position} heading={track.heading} stale={stale} />
        </MapCanvas>
        <MapLegend defaultOpen={false} className="absolute bottom-2 start-2 z-[500]" sections={{ roads: true, heat: false, markers: true, reroute: true }} />
      </div>
      <p className="text-xs text-ink-2" aria-live="polite">
        {position ? (stale ? t("map.truckStale") : t("map.truckLive")) : t("map.noTruck")}
      </p>
      {/* Text alternative to the canvas-drawn road colours. */}
      <div className="rounded-control border border-line bg-sunken p-3">
        <h3 className="text-sm font-medium text-ink">{t("map.roadsTitle")}</h3>
        {segs.status === "error" ? (
          <p className="mt-1 text-sm text-ink-2">{t("map.roadsError")}</p>
        ) : segs.status === "loading" && segs.segments.length === 0 ? (
          <p className="mt-1 text-sm text-ink-2">{c("states.loading")}</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
            {SEGMENT_STATUSES.filter((s) => s !== "open").map((s) => (
              <li key={s} className="flex items-center gap-1.5 text-sm text-ink">
                <StatusGlyph status={s} size={16} />
                <span>{c(`segmentStatus.${s}`)}</span>
                <span className="font-semibold tabular-nums">{counts[s]}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1.5 text-xs text-ink-3">
          {segs.truncated ? t("map.roadsTruncated") : t("map.roadsNote")}
        </p>
      </div>
    </div>
  );
}
