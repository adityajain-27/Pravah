from datetime import datetime
from enum import Enum
from typing import Dict, Any, Optional
from pydantic import BaseModel, Field


class NetworkEventType(str, Enum):
    INCIDENT_CREATED = "INCIDENT_CREATED"
    INCIDENT_VERIFIED = "INCIDENT_VERIFIED"
    ROAD_STATUS_CHANGED = "ROAD_STATUS_CHANGED"
    VEHICLE_DELAYED = "VEHICLE_DELAYED"
    SUPPLY_RISK_UPDATED = "SUPPLY_RISK_UPDATED"
    NETWORK_STATE_CHANGED = "NETWORK_STATE_CHANGED"


class NetworkEvent(BaseModel):
    event_id: str
    event_type: NetworkEventType
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    source_incident_id: Optional[str] = None
    target_edge_id: Optional[str] = None
    target_node_id: Optional[str] = None
    payload: Dict[str, Any] = Field(default_factory=dict)
    data_mode: str = "SYNTHETIC_DATA_MODE"
