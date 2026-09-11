import pytest
from app.digital_twin.graph.graph_manager import GraphManager
from app.digital_twin.cascade.cascade_engine import CascadeImpactEngine
from app.digital_twin.cascade.travel_time import TravelTimeEngine
from app.digital_twin.cascade.propagation_engine import CascadePropagationEngine
from app.digital_twin.adapters.feature1_adapter import Feature1IncidentAdapter


def test_feature1_adapter_integration():
    gm = GraphManager.get_instance()
    gm.reset_to_default()
    adapter = Feature1IncidentAdapter()

    incident_payload = {
        "incident_id": "INC-TEST-101",
        "incident_type": "LANDSLIDE",
        "severity": "HIGH",
        "accessibility_status": "COMPLETELY_BLOCKED",
        "latitude": 25.1167,
        "longitude": 94.3667,
        "road_name": "NH-702",
        "confidence": 0.92
    }

    event, match_res = adapter.process_feature1_incident(incident_payload)
    assert match_res["mapping_status"] == "MATCHED"
    assert event.source_incident_id == "INC-TEST-101"

    state = gm.get_state()
    assert len(state.blocked_edges) > 0


def test_cascade_engine_impact_analysis():
    gm = GraphManager.get_instance()
    gm.reset_to_default()

    adapter = Feature1IncidentAdapter()
    incident_payload = {
        "incident_id": "INC-TEST-102",
        "incident_type": "LANDSLIDE",
        "severity": "CRITICAL",
        "accessibility_status": "COMPLETELY_BLOCKED",
        "latitude": 25.1167,
        "longitude": 94.3667,
        "road_name": "NH-702",
        "confidence": 0.95
    }
    _, match_res = adapter.process_feature1_incident(incident_payload)
    matched_edge_id = match_res["matched_edge_id"]

    cascade_engine = CascadeImpactEngine()
    result = cascade_engine.analyze_incident_impact("INC-TEST-102", matched_edge_id)

    assert result.incident_id == "INC-TEST-102"
    assert result.direct_impact.status_after == "COMPLETELY_BLOCKED"
    assert len(result.explanations) > 0
    assert result.data_mode == "SYNTHETIC_DATA_MODE"


def test_travel_time_engine_route_delays():
    gm = GraphManager.get_instance()
    gm.reset_to_default()

    G, nodes, edges = gm.get_live_graph_snapshot()
    tt_engine = TravelTimeEngine()
    impact = tt_engine.calculate_travel_time_impact(G, nodes, edges)

    assert impact.origin_destination_pairs_evaluated > 0
    assert impact.accessibility_status in ("PASSABLE", "PASSABLE_WITH_DELAY", "UNREACHABLE")


def test_cascade_propagation_chain():
    gm = GraphManager.get_instance()
    gm.reset_to_default()
    G, nodes, edges = gm.get_live_graph_snapshot()

    prop_engine = CascadePropagationEngine()
    chain = prop_engine.propagate_cascade("EDGE_NODE_IMP_NODE_UKH", nodes, edges)

    assert len(chain) >= 2
    assert chain[0]["hop"] == 1
    assert "explanation" in chain[0]
