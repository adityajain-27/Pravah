import math
import networkx as nx
from typing import Dict, List, Any, Optional
from app.digital_twin.models.node import LogisticsNode
from app.digital_twin.models.edge import LogisticsEdge, RoadStatus
from app.digital_twin.models.impact import TravelTimeImpact


def _safe_round(val, decimals=1):
    """Safely round a value, returning None if inf/nan."""
    if val is None or (isinstance(val, float) and (math.isinf(val) or math.isnan(val))):
        return None
    return round(val, decimals)


class TravelTimeEngine:
    """
    Evaluates travel time delays and route disruptions across key origin-destination pairs.
    All infinity values are sanitized to None for JSON safety.
    """

    DEFAULT_OD_PAIRS = [
        ("NODE_GHY", "NODE_SHL", "Guwahati -> Shillong"),
        ("NODE_GHY", "NODE_KHM", "Guwahati -> Kohima"),
        ("NODE_KHM", "NODE_IMP", "Kohima -> Imphal"),
        ("NODE_IMP", "NODE_UKH", "Imphal -> Ukhrul"),
        ("NODE_IMP", "NODE_CHP", "Imphal -> Churachandpur"),
        ("NODE_SIL", "NODE_AIZ", "Silchar -> Aizawl"),
        ("NODE_SIL", "NODE_AGT", "Silchar -> Agartala"),
        ("NODE_TEZ", "NODE_ITA", "Tezpur -> Itanagar")
    ]

    def calculate_travel_time_impact(
        self,
        G: nx.DiGraph,
        nodes_dict: Dict[str, LogisticsNode],
        edges_dict: Dict[str, LogisticsEdge]
    ) -> TravelTimeImpact:
        # Build baseline graph with all edges OPEN
        base_G = nx.DiGraph()
        for n in nodes_dict:
            base_G.add_node(n)
        for e_id, edge in edges_dict.items():
            base_G.add_edge(edge.source_node, edge.target_node,
                            weight=edge.base_travel_time_minutes,
                            distance=edge.distance_km)

        # Build active graph with unblocked edges & degraded edge penalties
        active_G = nx.DiGraph()
        for n in nodes_dict:
            active_G.add_node(n)
        for e_id, edge in edges_dict.items():
            if edge.current_status != RoadStatus.COMPLETELY_BLOCKED:
                cap_factor = 100.0 / max(1.0, edge.capacity)
                effective_time = edge.base_travel_time_minutes * cap_factor
                active_G.add_edge(edge.source_node, edge.target_node,
                                  weight=effective_time,
                                  distance=edge.distance_km)

        affected_routes = []
        total_orig_time = 0.0
        total_new_time = 0.0
        total_delay = 0.0
        unreachable_count = 0

        for src, tgt, label in self.DEFAULT_OD_PAIRS:
            # Baseline route
            try:
                base_time = nx.dijkstra_path_length(base_G, src, tgt, weight="weight")
                base_path = nx.dijkstra_path(base_G, src, tgt, weight="weight")
            except (nx.NetworkXNoPath, nx.NodeNotFound):
                base_time = 0.0
                base_path = []

            # Active route
            try:
                new_time = nx.dijkstra_path_length(active_G, src, tgt, weight="weight")
                new_path = nx.dijkstra_path(active_G, src, tgt, weight="weight")
                is_reachable = True
            except (nx.NetworkXNoPath, nx.NodeNotFound):
                new_time = None
                new_path = []
                is_reachable = False
                unreachable_count += 1

            if is_reachable and new_time is not None:
                delay_min = max(0.0, new_time - base_time)
                delay_pct = (delay_min / max(1.0, base_time)) * 100.0 if base_time > 0 else 0.0
                status_str = "PASSABLE_WITH_DELAY" if delay_min > 5.0 else "NORMAL"
                total_new_time += new_time
                total_delay += delay_min
            else:
                delay_min = None
                delay_pct = 100.0
                status_str = "UNREACHABLE"

            total_orig_time += base_time

            affected_routes.append({
                "od_pair": label,
                "source": src,
                "target": tgt,
                "original_travel_time_minutes": _safe_round(base_time),
                "new_travel_time_minutes": _safe_round(new_time),
                "delay_minutes": _safe_round(delay_min),
                "delay_percentage": round(delay_pct, 1),
                "accessibility_status": status_str,
                "original_path": base_path,
                "new_path": new_path
            })

        reachable_count = len(self.DEFAULT_OD_PAIRS) - unreachable_count
        avg_orig = total_orig_time / len(self.DEFAULT_OD_PAIRS)
        avg_new = (total_new_time / reachable_count) if reachable_count > 0 else None
        avg_delay = (total_delay / reachable_count) if reachable_count > 0 else None
        avg_pct = ((avg_delay / max(1.0, avg_orig)) * 100.0) if avg_delay is not None else 100.0

        if unreachable_count > 0:
            overall_status = "UNREACHABLE"
        elif avg_delay is not None and avg_delay > 15.0:
            overall_status = "PASSABLE_WITH_DELAY"
        else:
            overall_status = "PASSABLE"

        return TravelTimeImpact(
            origin_destination_pairs_evaluated=len(self.DEFAULT_OD_PAIRS),
            original_travel_time_avg_min=round(avg_orig, 1),
            new_travel_time_avg_min=_safe_round(avg_new),
            avg_delay_minutes=_safe_round(avg_delay),
            avg_delay_percentage=round(avg_pct, 1),
            accessibility_status=overall_status,
            affected_routes=affected_routes
        )
