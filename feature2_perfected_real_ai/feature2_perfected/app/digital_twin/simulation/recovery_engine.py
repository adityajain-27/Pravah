from typing import Dict, List, Any, Optional
from app.digital_twin.models.edge import RoadStatus
from app.digital_twin.graph.graph_manager import GraphManager
from app.digital_twin.graph.snapshots import create_graph_snapshot
from app.digital_twin.resilience.resilience_engine import ResilienceEngine


class RecoverySimulationEngine:
    """
    Simulates multi-step timeline recovery for disrupted road corridors.
    """

    def __init__(self, resilience_engine: Optional[ResilienceEngine] = None):
        self.resilience_engine = resilience_engine or ResilienceEngine()

    def simulate_recovery_timeline(
        self,
        edge_id: str,
        graph_manager: Optional[GraphManager] = None
    ) -> Dict[str, Any]:
        gm = graph_manager or GraphManager.get_instance()
        G_live, nodes_live, edges_live = gm.get_live_graph_snapshot()

        timeline_steps = [
            {"hours": 0.0, "capacity": 0.0, "status": RoadStatus.COMPLETELY_BLOCKED},
            {"hours": 2.0, "capacity": 30.0, "status": RoadStatus.PARTIALLY_BLOCKED},
            {"hours": 5.0, "capacity": 70.0, "status": RoadStatus.DEGRADED},
            {"hours": 8.0, "capacity": 100.0, "status": RoadStatus.OPEN}
        ]

        recovery_phases = []

        for step in timeline_steps:
            sim_G, sim_nodes, sim_edges = create_graph_snapshot(G_live, nodes_live, edges_live)
            if edge_id in sim_edges:
                sim_edges[edge_id].current_status = step["status"]
                sim_edges[edge_id].capacity = step["capacity"]

            res_score = self.resilience_engine.calculate_resilience(sim_G, sim_nodes, sim_edges)

            recovery_phases.append({
                "elapsed_hours": step["hours"],
                "road_capacity_percentage": step["capacity"],
                "road_status": step["status"].value,
                "network_resilience_score": res_score.resilience_after,
                "connectivity_subscore": res_score.connectivity_subscore,
                "facility_access_subscore": res_score.facility_access_subscore
            })

        return {
            "edge_id": edge_id,
            "total_recovery_hours": 8.0,
            "timeline_phases": recovery_phases,
            "data_mode": "SYNTHETIC_DATA_MODE"
        }
