from typing import Dict, List, Any, Optional
from app.digital_twin.models.edge import LogisticsEdge, RoadStatus
from app.digital_twin.models.impact import VehicleImpact
from app.digital_twin.providers.vehicle_provider import SyntheticVehicleDataProvider


class VehicleImpactEngine:
    """
    Evaluates fleet vehicle impacts, trapped trucks, transit delays, and rerouting requirements.
    """

    def __init__(self, provider: SyntheticVehicleDataProvider = None):
        self.provider = provider or SyntheticVehicleDataProvider()

    def evaluate_vehicle_impacts(
        self,
        matched_edge_id: Optional[str],
        edges_dict: Dict[str, LogisticsEdge]
    ) -> VehicleImpact:
        if self.provider is None:
            return VehicleImpact(
                vehicle_impact_status="INSUFFICIENT_DATA",
                vehicles_affected_count=0,
                vehicles_trapped=[],
                vehicles_delayed=[],
                vehicles_requiring_rerouting=[],
                emergency_cargo_at_risk=[]
            )

        active_vehicles = self.provider.get_active_vehicles()
        if not active_vehicles:
            return VehicleImpact(
                vehicle_impact_status="INSUFFICIENT_DATA",
                vehicles_affected_count=0
            )

        trapped = []
        delayed = []
        rerouting = []
        emergency_cargo = []

        target_edge = edges_dict.get(matched_edge_id) if matched_edge_id else None
        target_road_id = target_edge.road_id if target_edge else None

        for v in active_vehicles:
            v_id = v["vehicle_id"]
            v_edge = v.get("current_edge_id")
            v_road = v.get("current_road_id")
            cargo = v.get("cargo", "STANDARD_CARGO")
            priority = v.get("cargo_priority", "NORMAL")

            is_on_blocked_edge = (matched_edge_id and v_edge == matched_edge_id) or (target_road_id and v_road == target_road_id)

            if is_on_blocked_edge:
                if target_edge and target_edge.current_status == RoadStatus.COMPLETELY_BLOCKED:
                    trapped.append(v_id)
                    rerouting.append({
                        "vehicle_id": v_id,
                        "cargo": cargo,
                        "priority": priority,
                        "current_road": v_road,
                        "recommended_action": "REROUTE_VIA_ALTERNATE_CORRIDOR",
                        "additional_delay_minutes": 45.0
                    })
                    if priority in ("EMERGENCY", "CRITICAL"):
                        emergency_cargo.append(f"{v_id}: {cargo}")
                else:
                    delayed.append({
                        "vehicle_id": v_id,
                        "cargo": cargo,
                        "priority": priority,
                        "delay_minutes": 25.0
                    })

        return VehicleImpact(
            vehicle_impact_status="DATA_AVAILABLE",
            vehicles_affected_count=len(trapped) + len(delayed),
            vehicles_trapped=trapped,
            vehicles_delayed=delayed,
            vehicles_requiring_rerouting=rerouting,
            emergency_cargo_at_risk=emergency_cargo
        )
