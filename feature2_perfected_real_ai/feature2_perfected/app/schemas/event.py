from datetime import datetime
from typing import Dict, Any, List
from pydantic import BaseModel, Field

class IntegrationEvent(BaseModel):
    event_id: str
    event_type: str  # INCIDENT_CREATED, INCIDENT_UPDATED, INCIDENT_RESOLVED, ALERT_PUBLISHED
    incident_id: str
    incident_type: str
    latitude: float
    longitude: float
    road_id: str
    road_name: str
    district: str
    state: str
    severity: str
    accessibility_status: str
    confidence: float
    status: str
    timestamp: datetime
    affected_targets: List[str] = Field(default_factory=lambda: ["GIS", "ROUTING", "TRUST_ENGINE", "COMMAND_CENTER", "PREDICTION_ENGINE"])
    payload: Dict[str, Any] = Field(default_factory=dict)
