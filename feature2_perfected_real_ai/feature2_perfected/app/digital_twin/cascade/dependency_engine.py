from typing import Dict, List, Any
from app.digital_twin.models.node import LogisticsNode, NodeType


class DependencyEngine:
    """
    Evaluates node and facility dependencies across the NER logistics network.
    """

    def get_node_dependencies(self, node_id: str, nodes_dict: Dict[str, LogisticsNode]) -> Dict[str, Any]:
        node = nodes_dict.get(node_id)
        if not node:
            return {"dependency_strength": 0.5, "primary_suppliers": [], "dependent_facilities": []}

        if node.node_type == NodeType.VILLAGE:
            return {
                "dependency_strength": 0.9,
                "primary_suppliers": ["NODE_GHY", "NODE_SIL", "NODE_IMP"],
                "dependent_facilities": [node.facility_type or "PRIMARY_HEALTH_CENTER"],
                "explanation": f"Village {node.name} depends heavily on primary regional highway access for essential medical supplies."
            }
        elif node.node_type == NodeType.HOSPITAL:
            return {
                "dependency_strength": 0.95,
                "primary_suppliers": ["NODE_GHY", "NODE_SIL"],
                "dependent_facilities": ["ICU", "EMERGENCY_WARD", "BLOOD_BANK"],
                "explanation": f"Hospital {node.name} relies on continuous logistics flows for oxygen and specialized pharmaceuticals."
            }
        elif node.node_type == NodeType.EMERGENCY_CENTER:
            return {
                "dependency_strength": 0.85,
                "primary_suppliers": ["NODE_GHY"],
                "dependent_facilities": ["DISASTER_RESPONSE_TEAM"],
                "explanation": f"Emergency Center {node.name} depends on transport corridors to deploy relief assets."
            }
        else:
            return {
                "dependency_strength": 0.6,
                "primary_suppliers": ["NODE_GHY"],
                "dependent_facilities": [],
                "explanation": f"Node {node.name} has standard operational logistics dependency."
            }
