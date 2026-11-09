import type L from "leaflet";

export type Cluster<T> = { lat: number; lon: number; items: T[] };

/**
 * Greedy grid clustering in screen space. Below `maxZoom` nearby points merge
 * into one cluster; at or above it every point stands alone. Pure and cheap
 * (one pass), so it can run on every zoom without a library.
 */
export function clusterPoints<T extends { lat: number; lon: number }>(
  items: T[],
  map: L.Map,
  zoom: number,
  opts: { radiusPx?: number; maxZoom?: number } = {},
): Cluster<T>[] {
  const radius = opts.radiusPx ?? 64;
  const maxZoom = opts.maxZoom ?? 11;
  if (zoom >= maxZoom || items.length < 2) return items.map((i) => ({ lat: i.lat, lon: i.lon, items: [i] }));
  const cells = new Map<string, T[]>();
  for (const it of items) {
    const p = map.project([it.lat, it.lon], zoom);
    const key = `${Math.floor(p.x / radius)}:${Math.floor(p.y / radius)}`;
    const arr = cells.get(key);
    if (arr) arr.push(it);
    else cells.set(key, [it]);
  }
  return Array.from(cells.values()).map((arr) => ({
    lat: arr.reduce((a, b) => a + b.lat, 0) / arr.length,
    lon: arr.reduce((a, b) => a + b.lon, 0) / arr.length,
    items: arr,
  }));
}