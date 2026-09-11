from enum import Enum
from typing import Optional, Dict, Any
from pydantic import BaseModel, Field


class NodeType(str, Enum):
    SUPPLY_HUB = "SUPPLY_HUB"
    WAREHOUSE = "WAREHOUSE"
    DISTRICT_CENTER = "DISTRICT_CENTER"
    VILLAGE = "VILLAGE"
    HOSPITAL = "HOSPITAL"
    EMERGENCY_CENTER = "EMERGENCY_CENTER"
    MARKET = "MARKET"
    TRANSPORT_DEPOT = "TRANSPORT_DEPOT"


class LogisticsNode(BaseModel):
    node_id: str
    node_type: NodeType
    name: str
    latitude: float
    longitude: float
    district: str
    state: str
    population_served: int = 0
    criticality_weight: float = 1.0  # 0.0 to 10.0 scale
    facility_type: Optional[str] = None
    supply_capacity: float = 100.0  # Percentage or units
    demand_level: float = 50.0      # Units per day / scale
    emergency_priority: int = 1     # 1 (highest) to 5 (lowest)
    is_active: bool = True
    metadata: Dict[str, Any] = Field(default_factory=dict)
