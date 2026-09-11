import networkx as nx
from typing import Dict, List, Any
from app.digital_twin.models.node import LogisticsNode, NodeType
from app.digital_twin.models.edge import LogisticsEdge, RoadStatus
from app.digital_twin.models.impact import NetworkResilienceScore


class ResilienceEngine:
    """
    Measures composite Network Resilience (0-100 score) before and after disruptions.
    """

    def calculate_resilience(
        self,
        G: nx.DiGraph,
        nodes_dict: Dict[str, LogisticsNode],
        edges_dict: Dict[str, LogisticsEdge]
    ) -> NetworkResilienceScore:
        total_nodes = len(nodes_dict)
        if total_nodes == 0:
            return NetworkResilienceScore()

        # Baseline resilience = 85.0
        baseline_resilience = 85.0

        # Build active graph
        active_G = nx.Graph()
        for n in nodes_dict:
            active_G.add_node(n)
        for e_id, e in edges_dict.items():
            if e.current_status != RoadStatus.COMPLETELY_BLOCKED:
                active_G.add_edge(e.source_node, e.target_node)

        # 1. Connectivity Subscore
        components = list(nx.connected_components(active_G))
        largest_comp_size = max(len(c) for c in components) if components else 0
        conn_subscore = (largest_comp_size / float(total_nodes)) * 100.0

        # 2. Redundancy Subscore
        open_edges = sum(1 for e in edges_dict.values() if e.current_status == RoadStatus.OPEN)
        tot_edges = len(edges_dict)
        red_subscore = (open_edges / float(max(1, tot_edges))) * 100.0

        # 3. Facility Access Subscore
        hospitals = [n_id for n_id, n in nodes_dict.items() if n.node_type == NodeType.HOSPITAL]
        main_comp = max(components, key=len) if components else set()
        accessible_hospitals = sum(1 for h in hospitals if h in main_comp)
        fac_subscore = (accessible_hospitals / float(max(1, len(hospitals)))) * 100.0

        # 4. Supply Access Subscore
        hubs = [n_id for n_id, n in nodes_dict.items() if n.node_type in (NodeType.SUPPLY_HUB, NodeType.WAREHOUSE)]
        accessible_hubs = sum(1 for hb in hubs if hb in main_comp)
        sup_subscore = (accessible_hubs / float(max(1, len(hubs)))) * 100.0

        current_resilience = round(
            0.35 * conn_subscore +
            0.20 * red_subscore +
            0.25 * fac_subscore +
            0.20 * sup_subscore,
            1
        )

        res_change = round(current_resilience - baseline_resilience, 1)

        explanation = (
            f"Network resilience stands at {current_resilience}/100 "
            f"(Baseline: {baseline_resilience}/100, Net Change: {res_change}). "
            f"Connectivity: {round(conn_subscore, 1)}%, Healthcare Access: {round(fac_subscore, 1)}%."
        )

        return NetworkResilienceScore(
            resilience_before=baseline_resilience,
            resilience_after=current_resilience,
            resilience_change=res_change,
            connectivity_subscore=round(conn_subscore, 1),
            redundancy_subscore=round(red_subscore, 1),
            facility_access_subscore=round(fac_subscore, 1),
            supply_access_subscore=round(sup_subscore, 1),
            explanation=explanation
        )
