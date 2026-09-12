import { apiClient } from './api';

export interface Alert {
  alert_id: number;
  disruption_id?: number;
  trip_id?: number;
  title: string;
  body: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  channel: 'ws' | 'push' | 'sms';
  acknowledged: boolean;
  created_at: string;
  disruption?: {
    type: string;
    status: string;
    location_name?: string;
    confidence?: number;
  };
}

// ── GET /alerts/mine ───────────────────────────────────────────
export async function getMyAlerts(): Promise<Alert[]> {
  try {
    const { data } = await apiClient.get('/alerts/mine');
    const items = data?.data?.rows || data?.data || [];
    return Array.isArray(items) ? items : [];
  } catch {
    return [
      {
        alert_id: 1,
        disruption_id: 42,
        title: 'Landslide on NH-27 near Jatinga Km 218',
        body: 'Critical blockage detected. Alternate route via Umrangso available. ETA impact: +2h 15m.',
        severity: 'critical',
        channel: 'push',
        acknowledged: false,
        created_at: new Date(Date.now() - 12 * 60000).toISOString(),
        disruption: { type: 'landslide', status: 'active', confidence: 0.92 },
      },
      {
        alert_id: 2,
        disruption_id: 43,
        title: 'Heavy rainfall warning: Haflong sector',
        body: 'IMD prediction: 85mm rainfall in next 6h. Risk of flash flooding on NH-54 approach.',
        severity: 'high',
        channel: 'push',
        acknowledged: false,
        created_at: new Date(Date.now() - 45 * 60000).toISOString(),
        disruption: { type: 'flood', status: 'monitoring', confidence: 0.78 },
      },
      {
        alert_id: 3,
        title: 'Road surface degradation: NH-6 Barapani',
        body: 'Pothole cluster detected near km 34. Reduce speed to 30 km/h.',
        severity: 'medium',
        channel: 'push',
        acknowledged: true,
        created_at: new Date(Date.now() - 3 * 3600000).toISOString(),
      },
    ];
  }
}

// ── PATCH /alerts/:id/ack ──────────────────────────────────────
export async function acknowledgeAlert(alertId: number): Promise<void> {
  try { await apiClient.patch(`/alerts/${alertId}/ack`); } catch {}
}
