from datetime import datetime
from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field


class DigitalTwinState(BaseModel):
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    active_incidents: List[str] = Field(default_factory=list)
    network_health: float = 100.0  # 0.0 to 100.0
    blocked_edges: List[str] = Field(default_factory=list)
    degraded_edges: List[str] = Field(default_factory=list)
    isolated_nodes: List[str] = Field(default_factory=list)
    affected_routes: List[Dict[str, Any]] = Field(default_factory=list)
    supply_risks: List[Dict[str, Any]] = Field(default_factory=list)
    vehicle_impacts: List[Dict[str, Any]] = Field(default_factory=list)
    data_mode: str = "SYNTHETIC_DATA_MODE"
    total_nodes: int = 0
    total_edges: int = 0
