from datetime import datetime
from enum import Enum
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class RoadStatus(str, Enum):
    OPEN = "OPEN"
    DEGRADED = "DEGRADED"
    PARTIALLY_BLOCKED = "PARTIALLY_BLOCKED"
    COMPLETELY_BLOCKED = "COMPLETELY_BLOCKED"
    UNKNOWN = "UNKNOWN"


class LogisticsEdge(BaseModel):
    edge_id: str
    source_node: str
    target_node: str
    road_id: str
    road_name: str
    distance_km: float
    base_travel_time_minutes: float
    road_type: str = "NATIONAL_HIGHWAY"
    capacity: float = 100.0  # Percentage throughput capacity (0 to 100)
    current_status: RoadStatus = RoadStatus.OPEN
    current_speed: float = 50.0  # km/h
    risk_score: float = 0.0      # 0 to 100
    incident_ids: List[str] = Field(default_factory=list)
    alternate_route_available: bool = True
    bridge_present: bool = False
    terrain_risk: float = 0.1     # 0.0 to 1.0
    weather_risk: float = 0.1     # 0.0 to 1.0
    historical_failure_rate: float = 0.05  # 0.0 to 1.0
    last_updated: datetime = Field(default_factory=datetime.utcnow)
    metadata: Dict[str, Any] = Field(default_factory=dict)
