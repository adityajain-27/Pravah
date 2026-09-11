import pytest
from app.digital_twin.models.node import LogisticsNode, NodeType
from app.digital_twin.models.edge import LogisticsEdge, RoadStatus
from app.digital_twin.models.state import DigitalTwinState
from app.digital_twin.models.event import NetworkEvent, NetworkEventType
from app.digital_twin.models.impact import CascadeImpactResult


def test_logistics_node_instantiation():
    node = LogisticsNode(
        node_id="NODE_TEST_1",
        node_type=NodeType.HOSPITAL,
        name="Test Regional Hospital",
        latitude=26.123,
        longitude=91.456,
        district="Kamrup",
        state="Assam",
        population_served=50000,
        criticality_weight=9.0
    )
    assert node.node_id == "NODE_TEST_1"
    assert node.node_type == NodeType.HOSPITAL
    assert node.population_served == 50000
    assert node.is_active is True


def test_logistics_edge_instantiation():
    edge = LogisticsEdge(
        edge_id="EDGE_TEST_1",
        source_node="NODE_A",
        target_node="NODE_B",
        road_id="NH-999",
        road_name="Test Expressway",
        distance_km=100.0,
        base_travel_time_minutes=120.0
    )
    assert edge.edge_id == "EDGE_TEST_1"
    assert edge.current_status == RoadStatus.OPEN
    assert edge.capacity == 100.0
    assert edge.alternate_route_available is True


def test_digital_twin_state_defaults():
    state = DigitalTwinState()
    assert state.data_mode == "SYNTHETIC_DATA_MODE"
    assert state.network_health == 100.0
    assert isinstance(state.blocked_edges, list)


def test_network_event_creation():
    event = NetworkEvent(
        event_id="EVT-100",
        event_type=NetworkEventType.INCIDENT_VERIFIED,
        source_incident_id="INC-1024"
    )
    assert event.event_type == NetworkEventType.INCIDENT_VERIFIED
    assert event.data_mode == "SYNTHETIC_DATA_MODE"


def test_cascade_impact_result_structure():
    res = CascadeImpactResult(incident_id="INC-1024")
    assert res.incident_id == "INC-1024"
    assert res.data_mode == "SYNTHETIC_DATA_MODE"
    assert res.direct_impact.status_after == "COMPLETELY_BLOCKED"
