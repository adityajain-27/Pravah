from datetime import datetime
from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field, model_validator
import math


def _sanitize_inf(v: Any) -> Any:
    """Convert float inf/nan to None for JSON safety."""
    if isinstance(v, float) and (math.isinf(v) or math.isnan(v)):
        return None
    return v


class DirectImpact(BaseModel):
    matched_edge_id: Optional[str] = None
    road_id: Optional[str] = None
    road_name: Optional[str] = None
    status_before: str = "OPEN"
    status_after: str = "COMPLETELY_BLOCKED"
    capacity_before: float = 100.0
    capacity_after: float = 0.0
    travel_time_multiplier: Optional[float] = None  # None = UNREACHABLE
    affected_routes_count: int = 0
    alternate_route_available: bool = False

    @model_validator(mode='after')
    def sanitize_inf_values(self):
        if self.travel_time_multiplier is not None and (math.isinf(self.travel_time_multiplier) or math.isnan(self.travel_time_multiplier)):
            self.travel_time_multiplier = None
        return self


class ConnectivityImpact(BaseModel):
    isolated_nodes: List[str] = Field(default_factory=list)
    isolated_villages: List[str] = Field(default_factory=list)
    disconnected_hospitals: List[str] = Field(default_factory=list)
    disconnected_emergency_centers: List[str] = Field(default_factory=list)
    disconnected_districts: List[str] = Field(default_factory=list)
    disconnected_supply_hubs: List[str] = Field(default_factory=list)
    total_isolated_nodes_count: int = 0


class TravelTimeImpact(BaseModel):
    origin_destination_pairs_evaluated: int = 0
    original_travel_time_avg_min: float = 0.0
    new_travel_time_avg_min: Optional[float] = 0.0  # None when fully unreachable
    avg_delay_minutes: Optional[float] = 0.0         # None when fully unreachable
    avg_delay_percentage: float = 0.0
    accessibility_status: str = "PASSABLE_WITH_DELAY"  # PASSABLE, PASSABLE_WITH_DELAY, UNREACHABLE
    affected_routes: List[Dict[str, Any]] = Field(default_factory=list)

    @model_validator(mode='after')
    def sanitize_inf_values(self):
        for field in ('new_travel_time_avg_min', 'avg_delay_minutes'):
            val = getattr(self, field)
            if val is not None and isinstance(val, float) and (math.isinf(val) or math.isnan(val)):
                setattr(self, field, None)
        return self


class PopulationImpact(BaseModel):
    directly_affected_population: int = 0
    indirectly_affected_population: int = 0
    total_population_impacted: int = 0
    affected_districts: List[str] = Field(default_factory=list)


class FacilityImpact(BaseModel):
    hospitals_affected: List[Dict[str, Any]] = Field(default_factory=list)
    emergency_facilities_affected: List[Dict[str, Any]] = Field(default_factory=list)
    high_priority_facilities_count: int = 0


class VehicleImpact(BaseModel):
    vehicle_impact_status: str = "DATA_AVAILABLE"  # DATA_AVAILABLE, INSUFFICIENT_DATA
    vehicles_affected_count: int = 0
    vehicles_trapped: List[str] = Field(default_factory=list)
    vehicles_delayed: List[Dict[str, Any]] = Field(default_factory=list)
    vehicles_requiring_rerouting: List[Dict[str, Any]] = Field(default_factory=list)
    emergency_cargo_at_risk: List[str] = Field(default_factory=list)


class SupplyImpact(BaseModel):
    supply_gap_probability: float = 0.0
    disrupted_commodities: List[str] = Field(default_factory=list)
    supply_gap_details: List[Dict[str, Any]] = Field(default_factory=list)
    overall_priority: str = "NORMAL"  # NORMAL, HIGH, CRITICAL, EMERGENCY


class CriticalityAnalysis(BaseModel):
    edge_criticality_score: float = 0.0
    criticality_category: str = "LOW"  # LOW, MEDIUM, HIGH, CRITICAL
    betweenness_centrality: float = 0.0
    is_articulation_point: bool = False
    is_bridge: bool = False
    no_alternative_penalty: float = 0.0
    reasons: List[str] = Field(default_factory=list)


class NetworkResilienceScore(BaseModel):
    resilience_before: float = 100.0
    resilience_after: float = 100.0
    resilience_change: float = 0.0
    connectivity_subscore: float = 100.0
    redundancy_subscore: float = 100.0
    facility_access_subscore: float = 100.0
    supply_access_subscore: float = 100.0
    explanation: str = ""


class InterventionRecommendation(BaseModel):
    option_id: str
    title: str
    action_type: str  # CLEAR_ROAD, REROUTE_VEHICLES, USE_ALT_SUPPLY_HUB, DEPLOY_LOCAL_STOCK, PRIORITIZE_EMERGENCY
    utility_score: float
    impact_reduction_score: float
    estimated_cost: float
    implementation_time_hours: float
    affected_population_protected: int
    critical_facilities_protected: int
    recommendation_mode: str = "RULE_BASED_OPTIMIZATION"  # RULE_BASED_OPTIMIZATION, DATA_DRIVEN_OPTIMIZATION
    justification: List[str] = Field(default_factory=list)


class UncertaintyAssessment(BaseModel):
    overall_confidence_level: str = "HIGH_CONFIDENCE"  # HIGH_CONFIDENCE, MEDIUM_CONFIDENCE, LOW_CONFIDENCE
    confidence_score: float = 1.0
    incident_confidence: float = 1.0
    gps_accuracy_score: float = 1.0
    road_match_confidence: float = 1.0
    network_completeness: float = 1.0
    reasons: List[str] = Field(default_factory=list)


class CascadeImpactResult(BaseModel):
    incident_id: str
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    direct_impact: DirectImpact = Field(default_factory=DirectImpact)
    connectivity_impact: ConnectivityImpact = Field(default_factory=ConnectivityImpact)
    travel_time_impact: TravelTimeImpact = Field(default_factory=TravelTimeImpact)
    population_impact: PopulationImpact = Field(default_factory=PopulationImpact)
    facility_impact: FacilityImpact = Field(default_factory=FacilityImpact)
    vehicle_impact: VehicleImpact = Field(default_factory=VehicleImpact)
    supply_impact: SupplyImpact = Field(default_factory=SupplyImpact)
    criticality_analysis: CriticalityAnalysis = Field(default_factory=CriticalityAnalysis)
    network_resilience: NetworkResilienceScore = Field(default_factory=NetworkResilienceScore)
    recommended_interventions: List[InterventionRecommendation] = Field(default_factory=list)
    uncertainty: UncertaintyAssessment = Field(default_factory=UncertaintyAssessment)
    explanations: List[str] = Field(default_factory=list)
    data_mode: str = "SYNTHETIC_DATA_MODE"
