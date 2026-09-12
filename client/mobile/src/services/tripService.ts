import { apiClient } from './api';

// ── Types matching schema: trips, vehicles ─────────────────────
export interface Trip {
  trip_id: number;
  vehicle_id: number;
  driver_id: string;
  shipment_id?: number;
  status: 'assigned' | 'in_transit' | 'delayed' | 'delivered';
  eta?: string;
  eta_p90?: string;
  planned_segment_ids?: number[];
  origin_name?: string;
  destination_name?: string;
  origin_geom?: { coordinates: [number, number] };
  dest_geom?: { coordinates: [number, number] };
  vehicle?: { reg_no: string; type: string; gvw_tonnes?: number };
  shipment?: { commodity_type: string };
  distance_km?: number;
  created_at?: string;
}

// ── GET trips for current driver ───────────────────────────────
export async function getMyTrips(): Promise<Trip[]> {
  try {
    const { data } = await apiClient.get('/trips', { params: { status: 'in_transit,assigned,delayed' } });
    const items = data?.data?.rows || data?.data || [];
    return Array.isArray(items) ? items : [];
  } catch {
    // Fallback demo data when endpoint is not built yet
    return [
      {
        trip_id: 8812,
        vehicle_id: 1,
        driver_id: '',
        status: 'in_transit',
        origin_name: 'Guwahati Depot',
        destination_name: 'Silchar Hub',
        distance_km: 342,
        eta_p90: new Date(Date.now() + 6 * 3600000).toISOString(),
        vehicle: { reg_no: 'AS-01-TC-4492', type: 'truck', gvw_tonnes: 16.2 },
        shipment: { commodity_type: 'medicine' },
      },
      {
        trip_id: 8813,
        vehicle_id: 1,
        driver_id: '',
        status: 'assigned',
        origin_name: 'Silchar Hub',
        destination_name: 'Imphal Depot',
        distance_km: 215,
        eta_p90: new Date(Date.now() + 18 * 3600000).toISOString(),
        vehicle: { reg_no: 'AS-01-TC-4492', type: 'truck' },
        shipment: { commodity_type: 'food' },
      },
      {
        trip_id: 8814,
        vehicle_id: 1,
        driver_id: '',
        status: 'assigned',
        origin_name: 'Imphal Depot',
        destination_name: 'Kohima Warehouse',
        distance_km: 135,
        vehicle: { reg_no: 'AS-01-TC-4492', type: 'truck' },
        shipment: { commodity_type: 'fuel' },
      },
    ];
  }
}

// ── GET single trip ────────────────────────────────────────────
export async function getTripById(id: number): Promise<Trip | null> {
  try {
    const { data } = await apiClient.get(`/trips/${id}`);
    return data?.data ?? null;
  } catch { return null; }
}
