import pytest
from app.digital_twin.graph.graph_manager import GraphManager
from app.digital_twin.simulation.what_if_engine import WhatIfSimulationEngine
from app.digital_twin.simulation.recovery_engine import RecoverySimulationEngine
from app.digital_twin.intervention.intervention_optimizer import InterventionOptimizer


def test_what_if_simulation_does_not_mutate_base_graph():
    gm = GraphManager.get_instance()
    gm.reset_to_default()
    state_before = gm.get_state()

    what_if = WhatIfSimulationEngine()
    sim_res = what_if.simulate_road_failure("NH-702")

    assert sim_res["simulated_road_id"] == "NH-702"
    assert sim_res["network_resilience_after"] <= sim_res["network_resilience_before"]

    # Verify base graph is completely unchanged!
    state_after = gm.get_state()
    assert state_after.network_health == state_before.network_health
    assert len(state_after.blocked_edges) == len(state_before.blocked_edges)


def test_recovery_timeline_simulation():
    gm = GraphManager.get_instance()
    gm.reset_to_default()

    rec_engine = RecoverySimulationEngine()
    rec_res = rec_engine.simulate_recovery_timeline("EDGE_NODE_IMP_NODE_UKH")

    assert rec_res["total_recovery_hours"] == 8.0
    assert len(rec_res["timeline_phases"]) == 4
    # Capacity should restore from 0% to 100%
    assert rec_res["timeline_phases"][0]["road_capacity_percentage"] == 0.0
    assert rec_res["timeline_phases"][-1]["road_capacity_percentage"] == 100.0


def test_intervention_optimizer_utility_ranking():
    gm = GraphManager.get_instance()
    gm.reset_to_default()
    G, nodes, edges = gm.get_live_graph_snapshot()

    optimizer = InterventionOptimizer()
    recs = optimizer.optimize_interventions(
        matched_edge_id="EDGE_NODE_IMP_NODE_UKH",
        isolated_nodes=["NODE_UKH"],
        vehicle_impact=None,
        supply_impact=None,
        facility_impact=None,
        nodes_dict=nodes,
        edges_dict=edges
    )

    assert len(recs) >= 3
    # First recommendation should have highest utility score
    assert recs[0].utility_score >= recs[1].utility_score
    assert recs[0].recommendation_mode == "RULE_BASED_OPTIMIZATION"
