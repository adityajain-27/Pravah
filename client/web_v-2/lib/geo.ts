// The ONLY place lon/lat order is swapped. API/bbox/field-reports use
// [lon, lat]; routes use {lat, lng}; Leaflet uses [lat, lng].
// Type-only Leaflet import: this module must stay importable from server code.
import type { LatLngBounds } from "leaflet";
import type { GeoJsonGeometry } from "@/lib/types/api";

export type Bbox = { min_lon: number; min_lat: number; max_lon: number; max_lat: number };

/** API / GeoJSON [lon, lat] -> Leaflet [lat, lng]. */
export function lonLatToLatLng(p: [number, number]): [number, number] {
  return [p[1], p[0]];
}

/** {lat, lng} or {lat, lon} -> Leaflet [lat, lng]. */
export function pointToLatLng(p: { lat: number } & ({ lng: number } | { lon: number })): [number, number] {
  return [p.lat, "lng" in p ? p.lng : p.lon];
}

export function boundsToBbox(b: LatLngBounds): Bbox {
  return { min_lon: b.getWest(), min_lat: b.getSouth(), max_lon: b.getEast(), max_lat: b.getNorth() };
}

/** Stable cache key; rounds to `precision` decimals so tiny pans reuse a cached fetch. */
export function bboxKey(b: Bbox, precision = 2): string {
  return [b.min_lon, b.min_lat, b.max_lon, b.max_lat].map((n) => n.toFixed(precision)).join(",");
}

export function pointCoords(geom: GeoJsonGeometry | null | undefined): { lat: number; lon: number } | null {
  if (!geom || geom.type !== "Point") return null;
  const [lon, lat] = geom.coordinates as number[];
  return { lat, lon };
}

/**
 * LineString → Leaflet's [lat, lon][] order. GeoJSON is [lon, lat], Leaflet is
 * [lat, lon], and getting that backwards puts a route through the Indian Ocean.
 */
export function lineCoords(geom: GeoJsonGeometry | null | undefined): [number, number][] | null {
  if (!geom || geom.type !== "LineString") return null;
  const coords = geom.coordinates as number[][];
  if (!Array.isArray(coords) || coords.length < 2) return null;
  return coords.map(([lon, lat]) => [lat, lon] as [number, number]);
}

/**
 * Polygon → Leaflet's outer-ring [lat, lon][] — the disruption buffer shape
 * created by incidents.repository.js#createWith1KmBuffer/createWith1KmBuffer.
 * Only the outer ring is drawn (index 0); this schema has no holed polygons.
 */
export function polygonCoords(geom: GeoJsonGeometry | null | undefined): [number, number][] | null {
  if (!geom || geom.type !== "Polygon") return null;
  const rings = geom.coordinates as number[][][];
  const outer = rings?.[0];
  if (!Array.isArray(outer) || outer.length < 3) return null;
  return outer.map(([lon, lat]) => [lat, lon] as [number, number]);
}
