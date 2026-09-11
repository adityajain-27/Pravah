import networkx as nx
from typing import Dict, List, Any, Optional
from app.digital_twin.models.node import LogisticsNode, NodeType
from app.digital_twin.models.edge import LogisticsEdge
from app.digital_twin.models.impact import CriticalityAnalysis


class CriticalityEngine:
    """
    Evaluates Road Segment Criticality using Graph Centrality, Articulation Points,
    Population & Facility Dependency, and Alternative Route Redundancy.
    """

    def analyze_edge_criticality(
        self,
        edge_id: Optional[str],
        G: nx.DiGraph,
        nodes_dict: Dict[str, LogisticsNode],
        edges_dict: Dict[str, LogisticsEdge]
    ) -> CriticalityAnalysis:
        if not edge_id or edge_id not in edges_dict:
            return CriticalityAnalysis(
                edge_criticality_score=0.0,
                criticality_category="LOW",
                betweenness_centrality=0.0,
                is_articulation_point=False,
                is_bridge=False,
                no_alternative_penalty=0.0,
                reasons=["No edge specified for criticality scoring."]
            )

        edge = edges_dict[edge_id]
        src_node = nodes_dict.get(edge.source_node)
        tgt_node = nodes_dict.get(edge.target_node)

        # 1. Undirected graph for topological bridge and articulation point analysis
        U_G = nx.Graph()
        for n in nodes_dict:
            U_G.add_node(n)
        for e_id, e in edges_dict.items():
            U_G.add_edge(e.source_node, e.target_node)

        is_bridge = (edge.source_node, edge.target_node) in nx.bridges(U_G) or (edge.target_node, edge.source_node) in nx.bridges(U_G)
        art_points = set(nx.articulation_points(U_G))
        is_art = edge.source_node in art_points or edge.target_node in art_points

        # 2. Edge Betweenness Centrality
        try:
            edge_betweenness = nx.edge_betweenness_centrality(U_G)
            pair_key = (edge.source_node, edge.target_node)
            rev_key = (edge.target_node, edge.source_node)
            b_score = edge_betweenness.get(pair_key, edge_betweenness.get(rev_key, 0.0))
        except Exception:
            b_score = 0.1

        # 3. Population & Facility Importance
        pop_served = (src_node.population_served if src_node else 0) + (tgt_node.population_served if tgt_node else 0)
        pop_component = min(30.0, (pop_served / 1000000.0) * 30.0)

        fac_imp = 0.0
        if src_node and src_node.node_type in (NodeType.HOSPITAL, NodeType.EMERGENCY_CENTER):
            fac_imp += 15.0
        if tgt_node and tgt_node.node_type in (NodeType.HOSPITAL, NodeType.EMERGENCY_CENTER):
            fac_imp += 15.0

        # 4. Redundancy & Historical Risk
        no_alt_penalty = 25.0 if not edge.alternate_route_available or is_bridge else 0.0
        hist_risk = edge.historical_failure_rate * 100.0 * 0.15

        centrality_component = b_score * 100.0 * 0.3

        # Formula: CRITICALITY SCORE = Graph Centrality + Population Dependency + Facility Importance + No Alt Penalty + Historical Risk
        raw_score = centrality_component + pop_component + fac_imp + no_alt_penalty + hist_risk
        final_score = round(max(0.0, min(100.0, raw_score)), 1)

        if final_score >= 75.0:
            category = "CRITICAL"
        elif final_score >= 50.0:
            category = "HIGH"
        elif final_score >= 25.0:
            category = "MEDIUM"
        else:
            category = "LOW"

        reasons = [
            f"Road {edge.road_name} ({edge.road_id}) connects {edge.source_node} and {edge.target_node}.",
            f"Edge betweenness centrality score: {round(b_score, 4)}.",
            f"Connects population of {pop_served:,} residents."
        ]
        if is_bridge:
            reasons.append("Identified as a SINGLE POINT OF FAILURE (Topological Bridge).")
        if not edge.alternate_route_available:
            reasons.append("No immediate alternative highway route available.")
        if fac_imp > 0:
            reasons.append("Directly serves critical healthcare / emergency response facilities.")

        return CriticalityAnalysis(
            edge_criticality_score=final_score,
            criticality_category=category,
            betweenness_centrality=round(b_score, 4),
            is_articulation_point=is_art,
            is_bridge=is_bridge,
            no_alternative_penalty=no_alt_penalty,
            reasons=reasons
        )
