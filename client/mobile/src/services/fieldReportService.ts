import { File } from 'expo-file-system';
import { apiClient } from './api';

// Matches schema: field_reports table + POST /field-reports contract
export interface FieldReportPayload {
  client_report_id?: string;
  lon: number;
  lat: number;
  gps_accuracy_m?: number;
  type: 'landslide' | 'flood' | 'road_damage' | 'bridge_damage' | 'congestion';
  severity: 'low' | 'medium' | 'high' | 'critical';
  photo_keys?: string[];
  note?: string;
  captured_at?: string;
}

export interface FieldReportResult {
  report_id?: number;
  status: 'confirmed' | 'pending' | 'rejected';
  message: string;
  confidence?: number;
}

function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// ── Photo upload: presign → PUT to R2 → return the key ─────────
// Photo bytes never go through Express (CLAUDE.md). Two steps:
//   1. POST /field-reports/photo-upload-url { content_type }
//      -> { key, upload_url }   (key is server-generated, see
//         storage.client.js#buildPhotoKey — we must not invent one)
//   2. PUT the raw file bytes straight to upload_url on Cloudflare R2.
// Then photo_keys carries the *key*, not the local file:// URI — which
// is what this screen used to send, so the report saved a path that only
// existed on that one phone and the dashboard had no image to show.
//
// expo-file-system's File.upload() does the PUT natively (no loading the
// whole JPEG into JS memory as a blob), and it must NOT go through
// apiClient — the presigned URL is signed for exactly these headers, so
// an extra Authorization header would break the signature.
const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export async function uploadReportPhoto(uri: string, mimeType?: string): Promise<string> {
  // R2 only accepts these three (storage.client.js#ALLOWED_CONTENT_TYPES);
  // anything else 400s at the presign step, so fall back to jpeg — which
  // is what the camera hands us anyway.
  const ext = uri.split('.').pop()?.toLowerCase() ?? '';
  const contentType =
    mimeType && MIME_BY_EXT[ext] !== undefined ? mimeType : (MIME_BY_EXT[ext] ?? 'image/jpeg');
  const content_type = ['image/jpeg', 'image/png', 'image/webp'].includes(contentType)
    ? contentType
    : 'image/jpeg';

  const { data } = await apiClient.post('/field-reports/photo-upload-url', { content_type });
  const key: string | undefined = data?.data?.key;
  const uploadUrl: string | undefined = data?.data?.upload_url;
  if (!key || !uploadUrl) throw new Error('Server did not return an upload URL');

  const result = await new File(uri).upload(uploadUrl, {
    httpMethod: 'PUT',
    headers: { 'Content-Type': content_type },
  });
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`Photo upload failed (${result.status})`);
  }

  return key;
}

// ── POST /field-reports ────────────────────────────────────────
export async function submitFieldReport(payload: FieldReportPayload): Promise<FieldReportResult> {
  const body = {
    client_report_id: payload.client_report_id || uuid(),
    lon: Number(payload.lon),
    lat: Number(payload.lat),
    gps_accuracy_m: payload.gps_accuracy_m ?? 10,
    type: payload.type,
    severity: payload.severity,
    photo_keys: payload.photo_keys || [],
    note: payload.note || '',
    captured_at: payload.captured_at || new Date().toISOString(),
  };

  // Errors deliberately propagate. This used to swallow everything and
  // report "queued, will sync when connectivity is restored" — but there
  // is no offline queue (offlineSync.ts is empty), so a rejected report
  // looked like a successful one and silently vanished.
  const { data } = await apiClient.post('/field-reports', body);
  const report = data?.data?.report || data?.data || {};
  const status = report.status || 'pending';
  return {
    report_id: report.report_id,
    status,
    confidence: data?.data?.confidence,
    message: status === 'confirmed'
      ? 'Report auto-verified by AI and published to the live disruption map.'
      : 'Report submitted for verification on the central web dashboard.',
  };
}

// ── GET /field-reports (officer's own) ─────────────────────────
// Fields are exactly what field-report.service.js#present returns. `note`
// and `location_name` are NOT among them — no such columns exist — so the
// history screen shows type/severity/status/coords, and the previous
// interface's optional `note`/`location_name` were only ever populated by
// the hardcoded fallback below, never by the API.
export interface FieldReport {
  report_id: number;
  client_report_id: string;
  reporter_id: string;
  type: string;
  severity: string;
  status: 'pending' | 'confirmed' | 'rejected';
  photo_keys: string[];
  gps_accuracy_m: number | null;
  snapped_segment_id: string | null;
  snap_distance_m: number | null;
  captured_at: string;
  created_at: string;
  lon?: number;
  lat?: number;
}

// GET /field-reports has no `reporter_id` filter (listQuerySchema is
// page/limit/status/type only) and returns every report in the officer's
// district, so "mine" is applied here against the caller's own id.
//
// Errors propagate. This used to return two invented reports — a landslide
// on NH-27 at Jatinga and a flood at Pagla Pahar, complete with plausible
// notes — whenever the request failed, including on the 403 a non-verifier
// role gets from this endpoint.
export async function getMyFieldReports(reporterId?: string): Promise<FieldReport[]> {
  const { data } = await apiClient.get('/field-reports', { params: { limit: 100 } });
  const items = data?.data ?? [];
  if (!Array.isArray(items)) return [];
  return reporterId ? items.filter((r: FieldReport) => r.reporter_id === reporterId) : items;
}
