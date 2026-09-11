from datetime import datetime
from typing import Optional, Dict, Any
from enum import Enum
from pydantic import BaseModel, Field

class AlertLevel(str, Enum):
    INFO = "INFO"
    WATCH = "WATCH"
    WARNING = "WARNING"
    HIGH_ALERT = "HIGH_ALERT"
    CRITICAL_ALERT = "CRITICAL_ALERT"

class AlertType(str, Enum):
    NEW_INCIDENT = "NEW_INCIDENT"
    SEVERITY_INCREASE = "SEVERITY_INCREASE"
    STATUS_CHANGE = "STATUS_CHANGE"
    RESOLUTION = "RESOLUTION"

class Alert(BaseModel):
    alert_id: str
    incident_id: str
    alert_type: AlertType
    alert_level: AlertLevel
    title: str
    message: str
    road_id: str
    road_name: str
    location_summary: str
    latitude: float
    longitude: float
    incident_type: str
    severity: str
    accessibility_status: str
    confidence: float
    created_at: datetime
    metadata: Dict[str, Any] = Field(default_factory=dict)
