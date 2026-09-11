from typing import Dict, List, Any
from app.digital_twin.models.node import LogisticsNode
from app.digital_twin.models.edge import LogisticsEdge, RoadStatus
from app.digital_twin.cascade.dependency_engine import DependencyEngine


class CascadePropagationEngine:
    """
    Simulates multi-hop dependency-aware cascade propagation across the network.
    Formula: next_impact = current_impact * dependency_strength * network_exposure * criticality_weight
    """

    def __init__(self, dependency_engine: DependencyEngine = None):
        self.dep_engine = dependency_engine or DependencyEngine()

    def propagate_cascade(
        self,
        initial_blocked_edge_id: str,
        nodes_dict: Dict[str, LogisticsNode],
        edges_dict: Dict[str, LogisticsEdge],
        initial_impact_score: float = 1.0,
        max_hops: int = 3
    ) -> List[Dict[str, Any]]:
        cascade_chain = []

        target_edge = edges_dict.get(initial_blocked_edge_id)
        if not target_edge:
            return cascade_chain

        src_node = nodes_dict.get(target_edge.source_node)
        tgt_node = nodes_dict.get(target_edge.target_node)

        # Hop 1: Direct edge failure
        hop1_impact = initial_impact_score
        cascade_chain.append({
            "hop": 1,
            "element_type": "ROAD_EDGE",
            "element_id": initial_blocked_edge_id,
            "name": f"Road Segment {target_edge.road_name}",
            "impact_level": round(hop1_impact, 2),
            "explanation": f"Road {target_edge.road_name} ({target_edge.road_id}) completely blocked."
        })

        # Hop 2: Primary node access loss
        affected_nodes = [n for n in [src_node, tgt_node] if n is not None]
        curr_impact = hop1_impact

        for n in affected_nodes:
            dep_info = self.dep_engine.get_node_dependencies(n.node_id, nodes_dict)
            dep_str = dep_info["dependency_strength"]
            exposure = 1.0 if not target_edge.alternate_route_available else 0.5
            crit_w = n.criticality_weight / 10.0

            hop2_impact = curr_impact * dep_str * exposure * crit_w
            hop2_impact = max(0.1, min(1.0, hop2_impact * 1.5))  # Normalized scale

            cascade_chain.append({
                "hop": 2,
                "element_type": "LOGISTICS_NODE",
                "element_id": n.node_id,
                "name": n.name,
                "impact_level": round(hop2_impact, 2),
                "explanation": f"{n.name} loses primary highway access over {target_edge.road_name} (Impact: {round(hop2_impact, 2)})."
            })

            # Hop 3: Facility / Supply gap impact downstream
            for fac in dep_info.get("dependent_facilities", []):
                hop3_impact = round(hop2_impact * 0.8, 2)
                cascade_chain.append({
                    "hop": 3,
                    "element_type": "FACILITY_SUPPLY",
                    "element_id": f"{n.node_id}_{fac}",
                    "name": f"{n.name} - {fac}",
                    "impact_level": hop3_impact,
                    "explanation": f"{fac} at {n.name} faces supply delivery delay / stockout risk."
                })

        return cascade_chain
