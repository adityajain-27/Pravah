from datetime import datetime
from typing import Optional, List, Dict, Any
from enum import Enum
from pydantic import BaseModel, Field


class IncidentType(str, Enum):
    LANDSLIDE = "LANDSLIDE"
    FLOOD = "FLOOD"
    ROAD_BLOCKAGE = "ROAD_BLOCKAGE"
    ROAD_DAMAGE = "ROAD_DAMAGE"
    BRIDGE_DAMAGE = "BRIDGE_DAMAGE"
    FALLEN_TREE = "FALLEN_TREE"
    TRAFFIC_DISRUPTION = "TRAFFIC_DISRUPTION"
    VEHICLE_INCIDENT = "VEHICLE_INCIDENT"
    INFRASTRUCTURE_DAMAGE = "INFRASTRUCTURE_DAMAGE"
    OTHER = "OTHER"


class SeverityLevel(str, Enum):
    LOW = "LOW"
    MODERATE = "MODERATE"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class IncidentLifecycleState(str, Enum):
    REPORTED = "REPORTED"
    UNDER_REVIEW = "UNDER_REVIEW"
    PROBABLE = "PROBABLE"
    HIGH_CONFIDENCE = "HIGH_CONFIDENCE"
    VERIFIED = "VERIFIED"
    ACTIVE = "ACTIVE"
    MITIGATION_IN_PROGRESS = "MITIGATION_IN_PROGRESS"
    PARTIALLY_RESOLVED = "PARTIALLY_RESOLVED"
    RESOLVED = "RESOLVED"


class AccessibilityStatus(str, Enum):
    UNKNOWN = "UNKNOWN"
    FULLY_ACCESSIBLE = "FULLY_ACCESSIBLE"
    DEGRADED = "DEGRADED"
    PARTIALLY_BLOCKED = "PARTIALLY_BLOCKED"
    PASSABLE_SINGLE_LANE = "PASSABLE_SINGLE_LANE"
    HAZARDOUS_PASSABLE = "HAZARDOUS_PASSABLE"
    COMPLETELY_BLOCKED = "COMPLETELY_BLOCKED"


class LocationStatus(str, Enum):
    UNKNOWN = "UNKNOWN"
    GPS_PROVIDED = "GPS_PROVIDED"
    APPROXIMATE = "APPROXIMATE"
    GIS_MATCHED = "GIS_MATCHED"
    GIS_FAILED = "GIS_FAILED"


class VerificationStatus(str, Enum):
    UNVERIFIED = "UNVERIFIED"
    AI_ASSESSED = "AI_ASSESSED"
    PENDING_VERIFICATION = "PENDING_VERIFICATION"
    VERIFIED = "VERIFIED"
    REJECTED = "REJECTED"


class IncidentClassification(BaseModel):
    primary_incident_type: IncidentType
    secondary_incident_types: List[IncidentType] = Field(default_factory=list)
    confidence: float
    supporting_evidence: List[str] = Field(default_factory=list)
    conflicting_evidence: List[str] = Field(default_factory=list)


class SeverityAssessment(BaseModel):
    overall_severity: SeverityLevel
    severity_score: float  # 0.0 to 100.0
    why_this_severity: List[str] = Field(default_factory=list)
    factors: Dict[str, Any] = Field(default_factory=dict)


class AccessibilityAssessment(BaseModel):
    accessibility_status: AccessibilityStatus
    confidence: float
    reasons: List[str] = Field(default_factory=list)


class ConfidenceBreakdown(BaseModel):
    overall_confidence: float
    confidence_level: str  # LOW | MODERATE | HIGH | VERY_HIGH
    model_confidence: float = 0.0
    evidence_agreement: float = 0.0
    data_completeness: float = 0.0
    data_quality: float = 0.0
    gps_quality: float = 0.0
    media_quality: float = 0.0
    report_freshness: float = 0.0
    reporter_reliability: float = 0.5
    positive_factors: List[str] = Field(default_factory=list)
    negative_factors: List[str] = Field(default_factory=list)


class DuplicateCheckResult(BaseModel):
    is_duplicate: bool
    matching_incident_id: Optional[str] = None
    similarity_score: float = 0.0
    spatial_distance_meters: float = 0.0
    time_difference_minutes: float = 0.0
    decision: str  # CREATE_NEW or MERGE_WITH_EXISTING
    explanation: List[str] = Field(default_factory=list)


class TimelineEvent(BaseModel):
    timestamp: datetime
    state: IncidentLifecycleState
    note: str
    triggered_by: str = "SYSTEM"


class VerificationAuditEntry(BaseModel):
    audit_id: str
    incident_id: str
    action: str
    actor: str
    timestamp: datetime
    previous_value: Optional[str] = None
    new_value: Optional[str] = None
    notes: Optional[str] = None


class DisruptionIncident(BaseModel):
    incident_id: str
    primary_incident_type: IncidentType
    secondary_incident_types: List[IncidentType] = Field(default_factory=list)

    # Location — all Optional to prevent fake location injection
    location_status: LocationStatus = LocationStatus.UNKNOWN
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    road_id: Optional[str] = None
    road_name: Optional[str] = None
    road_segment: Optional[str] = None
    district: Optional[str] = None
    state: Optional[str] = None

    severity: SeverityLevel
    accessibility_status: AccessibilityStatus

    confidence: float
    data_quality_score: float
    verification_status: VerificationStatus = VerificationStatus.UNVERIFIED

    first_reported_at: datetime
    last_updated_at: datetime
    status: IncidentLifecycleState

    linked_report_ids: List[str] = Field(default_factory=list)
    evidence_summary: Dict[str, Any] = Field(default_factory=dict)
    severity_breakdown: List[str] = Field(default_factory=list)
    confidence_breakdown: Optional[ConfidenceBreakdown] = None

    # Processing metadata
    data_source: str = "REAL"


class IncidentUpdate(BaseModel):
    incident_id: str
    updated_by: str
    new_status: Optional[IncidentLifecycleState] = None
    new_severity: Optional[SeverityLevel] = None
    new_accessibility: Optional[AccessibilityStatus] = None
    comment: Optional[str] = None
