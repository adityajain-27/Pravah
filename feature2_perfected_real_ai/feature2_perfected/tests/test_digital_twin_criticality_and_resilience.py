import pytest
from app.digital_twin.graph.graph_manager import GraphManager
from app.digital_twin.criticality.criticality_engine import CriticalityEngine
from app.digital_twin.resilience.resilience_engine import ResilienceEngine


def test_criticality_analysis_and_bridge_detection():
    gm = GraphManager.get_instance()
    gm.reset_to_default()
    G, nodes, edges = gm.get_live_graph_snapshot()

    crit_engine = CriticalityEngine()
    analysis = crit_engine.analyze_edge_criticality("EDGE_NODE_IMP_NODE_UKH", G, nodes, edges)

    assert analysis.edge_criticality_score >= 0.0
    assert analysis.criticality_category in ("LOW", "MEDIUM", "HIGH", "CRITICAL")
    assert len(analysis.reasons) > 0


def test_network_resilience_scoring():
    gm = GraphManager.get_instance()
    gm.reset_to_default()
    G, nodes, edges = gm.get_live_graph_snapshot()

    res_engine = ResilienceEngine()
    score = res_engine.calculate_resilience(G, nodes, edges)

    assert 0.0 <= score.resilience_after <= 100.0
    assert score.connectivity_subscore > 0.0
    assert score.facility_access_subscore > 0.0
    assert len(score.explanation) > 0
