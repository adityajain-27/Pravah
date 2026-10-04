// Real truck-aware routing against the FastAPI service in front of
// osrm-routed (Pravah-Sih-Staging/router) — see lib/config.ts's ROUTER_URL
// comment for why this is a separate call from lib/api/http.ts.

import { ROUTER_URL } from "@/lib/config";

export async function fetchRoute(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
  alternatives = true
) {
  const coords = `${from.lon},${from.lat};${to.lon},${to.lat}`;
  const url = `${ROUTER_URL}/route?coordinates=${coords}&overview=full&geometries=geojson&alternatives=${alternatives}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Router request failed: ${res.status}`);
  return res.json();
}

const PUBLIC_OSRM_BASE_URLS = [
  "https://routing.openstreetmap.de/routed-car/route/v1/driving",
  "https://router.project-osrm.org/route/v1/driving",
];

/**
 * Queries a standard publicly hosted OSRM instance (no API key required)
 * that only optimizes for baseline shortest ETA and ignores Pravah disruptions.
 */
export async function fetchNormalOsrmRoute(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number }
) {
  const coords = `${from.lon},${from.lat};${to.lon},${to.lat}`;
  let lastError: Error | null = null;

  for (const baseUrl of PUBLIC_OSRM_BASE_URLS) {
    try {
      const url = `${baseUrl}/${coords}?overview=full&geometries=geojson&alternatives=false`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Public OSRM responded ${res.status}`);
      return await res.json();
    } catch (err) {
      lastError = err instanceof Error ? err : new Error("Public OSRM request failed");
    }
  }

  throw lastError ?? new Error("Could not reach public OSRM router.");
}
