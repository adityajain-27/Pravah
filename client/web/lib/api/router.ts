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
