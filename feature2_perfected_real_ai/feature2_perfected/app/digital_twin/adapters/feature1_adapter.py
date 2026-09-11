from typing import Dict, Any, Tuple, Optional
from app.digital_twin.models.edge import RoadStatus
from app.digital_twin.models.event import NetworkEvent, NetworkEventType
from app.digital_twin.graph.graph_manager import GraphManager
from app.digital_twin.matching.incident_road_matcher import IncidentRoadMatcher


class Feature1IncidentAdapter:
    """
    Adapter converting Feature 1 Disruption Incident payloads into Digital Twin Network Events.
    """

    def __init__(self, matcher: Optional[IncidentRoadMatcher] = None):
        self.matcher = matcher or IncidentRoadMatcher()

    def process_feature1_incident(
        self,
        incident_data: Dict[str, Any],
        graph_manager: Optional[GraphManager] = None
    ) -> Tuple[NetworkEvent, Dict[str, Any]]:
        gm = graph_manager or GraphManager.get_instance()
        nodes_dict = gm.get_nodes()
        edges_dict = gm.get_edges()

        inc_id = incident_data.get("incident_id", "INC-UNKNOWN")
        lat = incident_data.get("latitude")
        lon = incident_data.get("longitude")
        road_hint = incident_data.get("road_name") or incident_data.get("road_id")
        accessibility = str(incident_data.get("accessibility_status", "COMPLETELY_BLOCKED")).upper()

        match_res = self.matcher.match_incident_to_edge(lat, lon, road_hint, nodes_dict, edges_dict)

        if match_res["mapping_status"] == "MATCHED":
            matched_edge_id = match_res["matched_edge_id"]
            
            # Map accessibility status to road status & capacity
            if "COMPLETELY_BLOCKED" in accessibility or "BLOCKED" in accessibility:
                new_status = RoadStatus.COMPLETELY_BLOCKED
                capacity = 0.0
            elif "PARTIALLY_BLOCKED" in accessibility or "SINGLE_LANE" in accessibility:
                new_status = RoadStatus.PARTIALLY_BLOCKED
                capacity = 30.0
            elif "DEGRADED" in accessibility or "HAZARDOUS" in accessibility:
                new_status = RoadStatus.DEGRADED
                capacity = 60.0
            else:
                new_status = RoadStatus.DEGRADED
                capacity = 50.0

            gm.update_edge_status(matched_edge_id, new_status, capacity, incident_id=inc_id)
            gm.register_incident(inc_id, incident_data)

            event = NetworkEvent(
                event_id=f"EVT-{inc_id}",
                event_type=NetworkEventType.INCIDENT_VERIFIED,
                source_incident_id=inc_id,
                target_edge_id=matched_edge_id,
                payload={
                    "road_status": new_status.value,
                    "capacity": capacity,
                    "match_details": match_res
                }
            )
            return event, match_res
        else:
            gm.register_incident(inc_id, incident_data)
            event = NetworkEvent(
                event_id=f"EVT-{inc_id}",
                event_type=NetworkEventType.INCIDENT_CREATED,
                source_incident_id=inc_id,
                target_edge_id=None,
                payload={
                    "mapping_status": "UNMATCHED",
                    "reason": match_res["explanation"]
                }
            )
            return event, match_res
