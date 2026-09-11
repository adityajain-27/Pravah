import pytest
from app.digital_twin.graph.network_builder import build_default_ner_network
from app.digital_twin.graph.graph_manager import GraphManager
from app.digital_twin.matching.incident_road_matcher import IncidentRoadMatcher, haversine_distance_meters
from app.digital_twin.models.edge import RoadStatus


def test_graph_initialization():
    G, nodes, edges = build_default_ner_network()
    assert len(nodes) >= 14
    assert len(edges) >= 20
    assert "NODE_GHY" in nodes
    assert "NODE_IMP" in nodes


def test_haversine_distance():
    # Distance between Guwahati (26.1445, 91.7362) and Shillong (25.5788, 91.8933) ~ 65-70 km
    dist = haversine_distance_meters(26.1445, 91.7362, 25.5788, 91.8933)
    assert 60000.0 <= dist <= 80000.0


def test_spatial_matching_matched():
    G, nodes, edges = build_default_ner_network()
    matcher = IncidentRoadMatcher(distance_threshold_meters=50000.0)
    # Coordinates near Imphal-Ukhrul road
    match_res = matcher.match_incident_to_edge(25.1, 94.3, "NH-702", nodes, edges)
    assert match_res["mapping_status"] == "MATCHED"
    assert match_res["matched_edge_id"] is not None
    assert match_res["match_confidence"] > 0.0


def test_spatial_matching_unmatched_far_out():
    G, nodes, edges = build_default_ner_network()
    matcher = IncidentRoadMatcher(distance_threshold_meters=10000.0)
    # Coordinates in Delhi (far outside NER)
    match_res = matcher.match_incident_to_edge(28.6139, 77.2090, None, nodes, edges)
    assert match_res["mapping_status"] == "UNMATCHED"
    assert match_res["matched_edge_id"] is None
    assert match_res["match_confidence"] == 0.0


def test_no_fake_road_assignment_when_gps_none():
    G, nodes, edges = build_default_ner_network()
    matcher = IncidentRoadMatcher()
    match_res = matcher.match_incident_to_edge(None, None, None, nodes, edges)
    assert match_res["mapping_status"] == "UNMATCHED"
    assert match_res["matched_edge_id"] is None


def test_graph_manager_singleton_and_resets():
    gm = GraphManager.get_instance()
    gm.reset_to_default()
    state = gm.get_state()
    assert state.network_health == 100.0
    assert len(state.blocked_edges) == 0

    # Test edge update
    gm.update_edge_status("EDGE_NODE_IMP_NODE_UKH", RoadStatus.COMPLETELY_BLOCKED, 0.0)
    state2 = gm.get_state()
    assert "EDGE_NODE_IMP_NODE_UKH" in state2.blocked_edges
