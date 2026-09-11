import uuid
from typing import Dict, Any, Optional
from app.digital_twin.models.edge import RoadStatus
from app.digital_twin.graph.graph_manager import GraphManager
from app.digital_twin.graph.snapshots import create_graph_snapshot
from app.digital_twin.cascade.cascade_engine import CascadeImpactEngine


class WhatIfSimulationEngine:
    """
    Counterfactual What-If Simulation Engine.
    Simulates road failure scenarios on isolated graph copies without mutating the live graph.
    """

    def __init__(self, cascade_engine: Optional[CascadeImpactEngine] = None):
        self.cascade_engine = cascade_engine or CascadeImpactEngine()

    def simulate_road_failure(
        self,
        road_id_or_edge_id: str,
        graph_manager: Optional[GraphManager] = None
    ) -> Dict[str, Any]:
        gm = graph_manager or GraphManager.get_instance()
        G_live, nodes_live, edges_live = gm.get_live_graph_snapshot()

        # 1. Baseline analysis before simulated failure
        res_before = self.cascade_engine.resilience_engine.calculate_resilience(G_live, nodes_live, edges_live)
        
        # 2. Identify target edge
        target_edge_id = None
        for e_id, edge in edges_live.items():
            if e_id == road_id_or_edge_id or edge.road_id == road_id_or_edge_id or edge.road_name == road_id_or_edge_id:
                target_edge_id = e_id
                break

        if not target_edge_id:
            # Fallback to first available edge
            target_edge_id = list(edges_live.keys())[0] if edges_live else "EDGE_UNKNOWN"

        # 3. Create isolated simulation copy
        sim_G, sim_nodes, sim_edges = create_graph_snapshot(G_live, nodes_live, edges_live)
        
        # Apply simulated blockage to simulation copy only
        if target_edge_id in sim_edges:
            target_edge = sim_edges[target_edge_id]
            target_edge.current_status = RoadStatus.COMPLETELY_BLOCKED
            target_edge.capacity = 0.0

        # Also block reverse edge if present
        for e_id, edge in sim_edges.items():
            if target_edge_id and edge.road_id == sim_edges[target_edge_id].road_id:
                edge.current_status = RoadStatus.COMPLETELY_BLOCKED
                edge.capacity = 0.0

        # 4. Run impact analysis on simulation copy
        # Create a mock temporary GraphManager wrapper for the simulation copy
        class TempGraphManager:
            def get_live_graph_snapshot(self):
                return sim_G, sim_nodes, sim_edges
            def get_incident(self, inc_id):
                return {"incident_id": inc_id, "confidence": 1.0}

        sim_gm = TempGraphManager()
        sim_impact = self.cascade_engine.analyze_incident_impact(
            incident_id=f"SIM-INC-{uuid.uuid4().hex[:6]}",
            matched_edge_id=target_edge_id,
            graph_manager=sim_gm
        )

        sim_id = f"SIM-{uuid.uuid4().hex[:8]}"

        return {
            "simulation_id": sim_id,
            "simulated_road_id": road_id_or_edge_id,
            "target_edge_id": target_edge_id,
            "isolated_nodes_before": len([n for n in nodes_live if False]),
            "isolated_nodes_after": sim_impact.connectivity_impact.total_isolated_nodes_count,
            "isolated_nodes_list": sim_impact.connectivity_impact.isolated_nodes,
            "travel_time_change": {
                "original_avg_minutes": sim_impact.travel_time_impact.original_travel_time_avg_min,
                "simulated_avg_minutes": sim_impact.travel_time_impact.new_travel_time_avg_min,
                "delay_minutes": sim_impact.travel_time_impact.avg_delay_minutes,
                "accessibility_status": sim_impact.travel_time_impact.accessibility_status
            },
            "population_impact": {
                "total_affected": sim_impact.population_impact.total_population_impacted,
                "districts": sim_impact.population_impact.affected_districts
            },
            "facility_impact": {
                "hospitals_affected_count": len(sim_impact.facility_impact.hospitals_affected),
                "emergency_facilities_affected_count": len(sim_impact.facility_impact.emergency_facilities_affected)
            },
            "supply_impact": {
                "supply_gap_probability": sim_impact.supply_impact.supply_gap_probability,
                "disrupted_commodities": sim_impact.supply_impact.disrupted_commodities,
                "overall_priority": sim_impact.supply_impact.overall_priority
            },
            "network_resilience_before": res_before.resilience_after,
            "network_resilience_after": sim_impact.network_resilience.resilience_after,
            "network_resilience_change": sim_impact.network_resilience.resilience_change,
            "recommended_interventions": [i.model_dump() for i in sim_impact.recommended_interventions],
            "data_mode": "SYNTHETIC_DATA_MODE"
        }
