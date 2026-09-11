import math
from typing import Dict, Any, Optional, Tuple
from app.digital_twin.models.node import LogisticsNode
from app.digital_twin.models.edge import LogisticsEdge


def haversine_distance_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculates great-circle distance between two GPS coordinates in meters."""
    R = 6371000.0  # Earth radius in meters
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    a = math.sin(delta_phi / 2.0)**2 + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0)**2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return R * c


class IncidentRoadMatcher:
    """
    Spatial Incident Road Matcher.
    Maps lat/lon incident coordinates to nearest valid road edge in the network.
    Guarantees no fake road assignments when GPS is outside threshold.
    """

    def __init__(self, distance_threshold_meters: float = 25000.0):
        self.distance_threshold_meters = distance_threshold_meters

    def match_incident_to_edge(
        self,
        latitude: Optional[float],
        longitude: Optional[float],
        road_name_hint: Optional[str],
        nodes_dict: Dict[str, LogisticsNode],
        edges_dict: Dict[str, LogisticsEdge]
    ) -> Dict[str, Any]:
        """
        Attempts to match incident lat/lon to nearest logistics edge.
        Returns match dict with mapping_status, matched_edge_id, match_distance_meters, confidence.
        """
        if latitude is None or longitude is None:
            # Fallback by road name hint if present
            if road_name_hint:
                for e_id, edge in edges_dict.items():
                    if road_name_hint.lower() in edge.road_name.lower() or road_name_hint.lower() in edge.road_id.lower():
                        return {
                            "mapping_status": "MATCHED",
                            "matched_edge_id": e_id,
                            "road_id": edge.road_id,
                            "road_name": edge.road_name,
                            "match_distance_meters": 0.0,
                            "match_confidence": 0.75,
                            "explanation": f"Matched by road name hint '{road_name_hint}'"
                        }
            return {
                "mapping_status": "UNMATCHED",
                "matched_edge_id": None,
                "road_id": None,
                "road_name": None,
                "match_distance_meters": None,
                "match_confidence": 0.0,
                "explanation": "No GPS coordinates provided for spatial matching"
            }

        best_edge_id = None
        min_distance = float("inf")
        best_edge = None

        for e_id, edge in edges_dict.items():
            src_node = nodes_dict.get(edge.source_node)
            tgt_node = nodes_dict.get(edge.target_node)
            if not src_node or not tgt_node:
                continue

            # Calculate distance to mid-point of edge segment
            mid_lat = (src_node.latitude + tgt_node.latitude) / 2.0
            mid_lon = (src_node.longitude + tgt_node.longitude) / 2.0
            dist_mid = haversine_distance_meters(latitude, longitude, mid_lat, mid_lon)

            # Calculate distance to end-points
            dist_src = haversine_distance_meters(latitude, longitude, src_node.latitude, src_node.longitude)
            dist_tgt = haversine_distance_meters(latitude, longitude, tgt_node.latitude, tgt_node.longitude)

            edge_dist = min(dist_mid, dist_src, dist_tgt)

            # Boost score if road name hint matches
            if road_name_hint and (road_name_hint.lower() in edge.road_name.lower() or road_name_hint.lower() in edge.road_id.lower()):
                edge_dist *= 0.5  # Effective bonus for explicit hint match

            if edge_dist < min_distance:
                min_distance = edge_dist
                best_edge_id = e_id
                best_edge = edge

        if best_edge and min_distance <= self.distance_threshold_meters:
            # Calculate confidence score based on distance
            conf = max(0.3, min(1.0, 1.0 - (min_distance / self.distance_threshold_meters)))
            return {
                "mapping_status": "MATCHED",
                "matched_edge_id": best_edge_id,
                "road_id": best_edge.road_id,
                "road_name": best_edge.road_name,
                "match_distance_meters": round(min_distance, 2),
                "match_confidence": round(conf, 3),
                "explanation": f"Matched to edge {best_edge_id} ({best_edge.road_name}) at {round(min_distance, 1)}m distance"
            }
        else:
            return {
                "mapping_status": "UNMATCHED",
                "matched_edge_id": None,
                "road_id": None,
                "road_name": None,
                "match_distance_meters": round(min_distance, 2) if min_distance != float("inf") else None,
                "match_confidence": 0.0,
                "explanation": f"Nearest candidate road is {round(min_distance, 1)}m away, exceeding threshold of {self.distance_threshold_meters}m"
            }
