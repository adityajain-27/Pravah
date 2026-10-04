import type { FieldReport, FieldReportStatus } from "@/lib/types/api";

/**
 * What GET /field-reports actually returns can be wider (or narrower) than the
 * shared FieldReport type: the server SELECT also includes description,
 * ai_caption, highway_ref, landmark_a/b and the quality/credibility/confidence
 * scores, and `status` is missing on some server builds (the column was dropped
 * in favour of scores + votes). Everything beyond the shared type is optional
 * here and rendered only when present.
 */
export type TriageReport = Omit<FieldReport, "status"> & {
  status?: FieldReportStatus | null;
  incident_type?: string | null;
  description?: string | null;
  ai_caption?: string | null;
  highway_ref?: string | null;
  landmark_a?: string | null;
  landmark_b?: string | null;
  /** Possible future dedicated ML score columns. */
  ml_score?: number | null;
  score?: number | null;
  quality_score?: number | null;
  credibility_score?: number | null;
  confidence_score?: number | null;
  report_quality_score?: number | null;
  agreement_score?: number | null;
  reporter_trust_at_submit?: number | null;
};

import { FIELD_REPORT_REVIEW_ROLES } from "@/lib/roles";

export const REPORT_TYPES = [
  "landslide", "flood", "road_damage", "bridge_damage", "congestion", "road_blockage", "traffic_disruption", "other",
] as const;

export const VERIFIER_ROLES = FIELD_REPORT_REVIEW_ROLES;

export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
