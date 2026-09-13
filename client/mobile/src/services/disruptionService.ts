import { apiClient } from './api';

export interface Disruption {
  id: number | string;
  type: string;
  status: string;
  severity: string;
  confidence?: number;
  title?: string;
  description?: string;
  location_name?: string;
  latitude?: number;
  longitude?: number;
  lat?: number;
  lng?: number;
  geom?: {
    type: string;
    coordinates: [number, number]; // [lng, lat]
  };
  affected_road?: string;
  reported_at?: string;
  reportedAt?: string;
  created_at?: string;
  updated_at?: string;
}

export interface DisruptionListResponse {
  data: Disruption[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface DisruptionFilters {
  page?: number;
  limit?: number;
  zone_id?: number;
  type?: string;
  status?: string;
  min_confidence?: number;
}

function normalizeDisruption(item: any): Disruption {
  let lat = item.latitude ?? item.lat;
  let lng = item.longitude ?? item.lng;

  if (item.geom?.coordinates && Array.isArray(item.geom.coordinates)) {
    lng = item.geom.coordinates[0];
    lat = item.geom.coordinates[1];
  }

  return {
    ...item,
    latitude: lat != null ? Number(lat) : undefined,
    longitude: lng != null ? Number(lng) : undefined,
    lat: lat != null ? Number(lat) : undefined,
    lng: lng != null ? Number(lng) : undefined,
    severity: item.severity || (item.status === 'impassable' ? 'critical' : item.status === 'heavy_avoid' ? 'high' : 'moderate'),
    title: item.title || `${(item.type || 'Disruption').replace(/_/g, ' ').toUpperCase()}`,
  };
}

/**
 * List active disruptions — PUBLIC endpoint, connects directly to DB.
 *
 * Errors propagate. This used to catch everything and return `data: []`,
 * which told the driver "the roads are clear" — the most reassuring thing
 * this app can say — when in fact the request had failed. Callers surface
 * the error instead.
 */
export async function listDisruptions(
  filters?: DisruptionFilters
): Promise<DisruptionListResponse> {
  const { data } = await apiClient.get('/disruptions', { params: filters });
  const rawList = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
  const normalized = rawList.map(normalizeDisruption);

  return {
    data: normalized,
    pagination: data?.pagination || { page: 1, limit: normalized.length, total: normalized.length, totalPages: 1 },
  };
}

/**
 * Quick helper to fetch array of active disruptions.
 */
export async function fetchActiveDisruptions(): Promise<Disruption[]> {
  const res = await listDisruptions({ status: 'active' });
  return res.data;
}

/**
 * Get a single disruption by ID.
 */
export async function getDisruptionById(id: number): Promise<Disruption | null> {
  try {
    const { data } = await apiClient.get(`/disruptions/${id}`);
    return data?.data ? normalizeDisruption(data.data) : null;
  } catch (error: any) {
    console.warn(`Failed to fetch disruption ${id}:`, error?.message);
    return null;
  }
}
