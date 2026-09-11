from datetime import datetime
from typing import Optional, List, Dict, Any
from enum import Enum
from pydantic import BaseModel, Field


class RegionStatus(str, Enum):
    IN_REGION = "IN_REGION"
    NEAR_REGION = "NEAR_REGION"
    OUT_OF_REGION = "OUT_OF_REGION"
    UNKNOWN = "UNKNOWN"


class TimestampStatus(str, Enum):
    FRESH = "FRESH"
    RECENT = "RECENT"
    STALE = "STALE"
    HISTORICAL = "HISTORICAL"
    UNKNOWN = "UNKNOWN"


class DataSource(str, Enum):
    """Marks provenance of data to prevent mixing real and simulated records (GAP 19)"""
    REAL = "REAL"
    SIMULATED = "SIMULATED"
    IMPORTED = "IMPORTED"
    MOCK = "MOCK"


class ProcessingStatus(str, Enum):
    """Tracks granular pipeline processing state (GAP 14)"""
    RECEIVED = "RECEIVED"
    VALIDATING = "VALIDATING"
    PROCESSING_TEXT = "PROCESSING_TEXT"
    PROCESSING_VOICE = "PROCESSING_VOICE"
    PROCESSING_IMAGE = "PROCESSING_IMAGE"
    PROCESSING_VIDEO = "PROCESSING_VIDEO"
    FUSING_EVIDENCE = "FUSING_EVIDENCE"
    ANALYZING_INCIDENT = "ANALYZING_INCIDENT"
    COMPLETED = "COMPLETED"
    PARTIALLY_COMPLETED = "PARTIALLY_COMPLETED"
    FAILED = "FAILED"


class FieldReport(BaseModel):
    report_id: str
    reporter_id: Optional[str] = None
    timestamp: Optional[datetime] = None

    latitude: Optional[float] = None
    longitude: Optional[float] = None
    gps_accuracy_meters: Optional[float] = None

    text: Optional[str] = None

    photo_urls: List[str] = Field(default_factory=list)
    video_urls: List[str] = Field(default_factory=list)
    voice_url: Optional[str] = None

    selected_incident_type: Optional[str] = None
    selected_severity: Optional[str] = None
    accessibility_status: Optional[str] = None

    # Data source tag — NEVER mix real and simulated without metadata
    data_source: DataSource = DataSource.REAL

    metadata: Dict[str, Any] = Field(default_factory=dict)


class CompletenessScore(BaseModel):
    overall_score: float  # 0.0 to 1.0
    present_fields: List[str]
    missing_fields: List[str]
    details: Dict[str, float]


class MediaValidation(BaseModel):
    media_url: str
    media_type: str  # photo, video, voice
    is_valid: bool
    error_message: Optional[str] = None


class ValidationResult(BaseModel):
    is_valid: bool
    completeness: CompletenessScore
    region_status: RegionStatus
    timestamp_status: TimestampStatus
    media_validations: List[MediaValidation] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)


class ProcessingStatusResponse(BaseModel):
    """Response schema for GET /field-reports/{report_id}/status (GAP 14)"""
    report_id: str
    status: ProcessingStatus
    completeness_score: float
    completed_steps: List[str]
    pending_steps: List[str]
    failed_steps: List[str]
    linked_incident_id: Optional[str] = None
    incident_status: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    error: Optional[str] = None
