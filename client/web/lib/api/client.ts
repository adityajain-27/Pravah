// Typed client for the real PRAVAH backend. No mock data — every
// function here is a straight fetch against a live endpoint.

import type {
  Alert,
  DigitalTwinState,
  DisruptionIncident,
  InterventionRecommendation,
  IsolatedNodesResponse,
  NetworkResilienceScore,
  VehicleTelemetry,
} from "@/lib/types/api";

const BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "https://api.pravah-ner.tech/api/v1";
export const ROUTER_BASE = process.env.NEXT_PUBLIC_ROUTER_URL ?? "https://router.pravah-ner.tech";

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`);
  return res.json();
}

async function postJSON<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`POST ${path} failed: ${res.status}`);
  return res.json();
}

export const api = {
  incidents: () => getJSON<DisruptionIncident[]>("/incidents"),
  alerts: () => getJSON<Alert[]>("/alerts"),
  vehicles: () =>
    getJSON<{ total_vehicles: number; emergency_vehicles_count: number; vehicles: VehicleTelemetry[] }>(
      "/digital-twin/vehicles"
    ),
  resilience: () => getJSON<NetworkResilienceScore>("/digital-twin/resilience"),
  isolatedNodes: () => getJSON<IsolatedNodesResponse>("/digital-twin/isolated-nodes"),
  twinState: () => getJSON<DigitalTwinState>("/digital-twin/state"),
  verifyIncident: (id: string, actor = "authority_web") =>
    postJSON(`/incidents/${id}/verify?actor=${encodeURIComponent(actor)}`),
  rejectIncident: (id: string, actor = "authority_web") =>
    postJSON(`/incidents/${id}/reject?actor=${encodeURIComponent(actor)}`),
  recommendIntervention: (incident_id: string) =>
    postJSON<InterventionRecommendation[]>("/digital-twin/recommend-intervention", { incident_id }),
  streamUrl: () => `${BASE}/digital-twin/stream`,
};

/** Real truck-aware route between two NER coordinates, risk-annotated by the router service. */
export async function fetchRoute(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
  alternatives = true
) {
  const coords = `${from.lon},${from.lat};${to.lon},${to.lat}`;
  const url = `${ROUTER_BASE}/route?coordinates=${coords}&overview=full&geometries=geojson&alternatives=${alternatives}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Router request failed: ${res.status}`);
  return res.json();
}
