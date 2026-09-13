import { routerClient } from './api';

/**
 * Direct client for the Router API (FastAPI proxy over OSRM).
 * Calls router.pravah-ner.tech for truck-aware routing with risk annotations.
 */

export interface RouteCoordinate {
  latitude: number;
  longitude: number;
}

export interface RiskSummary {
  max_risk_score: number | null;
  high_risk_segments: number;
  medium_risk_segments: number;
  risk_label: 'HIGH' | 'MEDIUM' | 'LOW' | 'UNKNOWN';
  scored_segments: number;
}

export interface OSRMRoute {
  geometry: {
    type: 'LineString';
    coordinates: [number, number][]; // [lng, lat]
  };
  distance: number; // meters
  duration: number; // seconds
  risk_summary?: RiskSummary;
  legs: Array<{
    distance: number;
    duration: number;
    summary: string;
    steps?: Array<{
      distance: number;
      duration: number;
      name: string;
      maneuver: {
        type: string;
        modifier?: string;
        location: [number, number];
      };
    }>;
  }>;
}

export interface OSRMResponse {
  code: string;
  routes: OSRMRoute[];
  waypoints: Array<{
    name: string;
    location: [number, number];
  }>;
}

/**
 * Get truck-aware route between two NER coordinates.
 * Returns OSRM response with risk annotation per route.
 * Falls back to public OSRM router if backend router is offline.
 */
export async function getRoute(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
  alternatives: boolean = true
): Promise<OSRMResponse> {
  const coordinates = `${originLng},${originLat};${destLng},${destLat}`;
  try {
    const { data } = await routerClient.get('/route', {
      params: {
        coordinates,
        overview: 'full',
        geometries: 'geojson',
        steps: true,
        annotations: true,
        alternatives,
      },
    });
    return data;
  } catch (error: any) {
    console.warn('Backend router unreachable, falling back to public OSRM:', error?.message);
    // Public OSRM fallback: geometry only. It's a car profile with no
    // knowledge of NER bridge limits or disruption risk, so the route line
    // is usable but risk is genuinely unknown.
    //
    // This used to attach a synthesised risk_summary here — LOW for the
    // first route, MEDIUM for the rest, with invented segment counts and
    // scores. Those numbers looked exactly like real output from router/'s
    // risk annotator, so a fallback route could tell a driver a stretch was
    // low-risk when nothing had scored it. risk_summary is now left absent
    // and callers render it as unknown.
    const fallbackUrl = `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=true&alternatives=${alternatives}`;
    const res = await fetch(fallbackUrl);
    return await res.json();
  }
}

/**
 * Convert OSRM GeoJSON coordinates ([lng, lat]) to React Native Maps format
 */
export function decodeRouteGeometry(route: OSRMRoute): RouteCoordinate[] {
  if (!route.geometry?.coordinates) return [];
  return route.geometry.coordinates.map(([lng, lat]) => ({
    latitude: lat,
    longitude: lng,
  }));
}

/**
 * Format duration in seconds to human-readable string
 */
export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

/**
 * Format distance in meters to human-readable string
 */
export function formatDistance(meters: number): string {
  const km = meters / 1000;
  return km >= 10 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`;
}

/**
 * Get distance matrix between multiple NER coordinates.
 */
export async function getTable(
  coordinates: Array<{ lat: number; lng: number }>
): Promise<any> {
  const coordStr = coordinates.map((c) => `${c.lng},${c.lat}`).join(';');
  const { data } = await routerClient.get('/table', {
    params: {
      coordinates: coordStr,
      annotations: 'duration,distance',
    },
  });
  return data;
}
