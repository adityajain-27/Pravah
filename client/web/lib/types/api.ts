// Types mirroring the real FastAPI backend's Pydantic schemas
// (feature2_perfected_real_ai). No mock/fabricated data lives here —
// every field maps 1:1 to what the API actually returns.

export type SeverityLevel = "LOW" | "MODERATE" | "HIGH" | "CRITICAL";
export type IncidentLifecycleState =
  | "REPORTED" | "UNDER_REVIEW" | "PROBABLE" | "HIGH_CONFIDENCE"
  | "VERIFIED" | "ACTIVE" | "MITIGATION_IN_PROGRESS" | "PARTIALLY_RESOLVED" | "RESOLVED";
export type VerificationStatus = "UNVERIFIED" | "AI_ASSESSED" | "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED";
export type IncidentType =
  | "LANDSLIDE" | "FLOOD" | "ROAD_BLOCKAGE" | "ROAD_DAMAGE" | "BRIDGE_DAMAGE"
  | "FALLEN_TREE" | "TRAFFIC_DISRUPTION" | "VEHICLE_INCIDENT" | "INFRASTRUCTURE_DAMAGE" | "OTHER";

export type DisruptionIncident = {
  incident_id: string;
  primary_incident_type: IncidentType;
  secondary_incident_types: IncidentType[];
  latitude: number | null;
  longitude: number | null;
  road_id: string | null;
  road_name: string | null;
  district: string | null;
  state: string | null;
  severity: SeverityLevel;
  accessibility_status: string;
  confidence: number; // 0.0 - 1.0
  data_quality_score: number;
  verification_status: VerificationStatus;
  first_reported_at: string;
  last_updated_at: string;
  status: IncidentLifecycleState;
  linked_report_ids: string[];
  evidence_summary: Record<string, unknown>;
};

export type Alert = {
  alert_id: string;
  incident_id: string;
  alert_type: "NEW_INCIDENT" | "SEVERITY_INCREASE" | "STATUS_CHANGE" | "RESOLUTION";
  alert_level: "INFO" | "WATCH" | "WARNING" | "HIGH_ALERT" | "CRITICAL_ALERT";
  title: string;
  message: string;
  road_name: string;
  location_summary: string;
  latitude: number;
  longitude: number;
  severity: string;
  confidence: number;
  created_at: string;
};

export type VehicleTelemetry = {
  vehicle_id: string;
  license_plate: string;
  vehicle_type: string;
  cargo_type: string;
  cargo_description: string;
  is_emergency: boolean;
  operator: string;
  origin: string;
  destination: string;
  status: string;
  current_lat: number;
  current_lon: number;
  progress_pct: number;
  eta_minutes: number | null;
  rerouted_at: string | null;
  alerts: string[];
};

export type NetworkResilienceScore = {
  resilience_before: number;
  resilience_after: number;
  resilience_change: number;
  connectivity_subscore: number;
  redundancy_subscore: number;
  facility_access_subscore: number;
  supply_access_subscore: number;
  explanation: string;
};

export type IsolatedNodesResponse = {
  isolated_nodes_count: number;
  details: { node_id: string; name: string; district: string; population_served: number }[];
  data_mode: string;
};

export type DigitalTwinState = {
  network_health: number;
  blocked_edges: string[];
  degraded_edges: string[];
  isolated_nodes: string[];
  total_nodes: number;
  total_edges: number;
  data_mode: string;
};

export type InterventionRecommendation = {
  option_id: string;
  title: string;
  action_type: string;
  utility_score: number;
  impact_reduction_score: number;
  estimated_cost: number;
  implementation_time_hours: number;
  affected_population_protected: number;
  justification: string[];
};
