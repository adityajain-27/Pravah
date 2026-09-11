import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_digital_twin_initialize_endpoint():
    res = client.post("/api/v1/digital-twin/initialize")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "INITIALIZED"


def test_digital_twin_get_state_endpoint():
    res = client.get("/api/v1/digital-twin/state")
    assert res.status_code == 200
    data = res.json()
    assert data["data_mode"] == "SYNTHETIC_DATA_MODE"
    assert "network_health" in data


def test_digital_twin_events_incident_endpoint():
    payload = {
        "incident_id": "INC-API-101",
        "incident_type": "LANDSLIDE",
        "severity": "CRITICAL",
        "accessibility_status": "COMPLETELY_BLOCKED",
        "latitude": 25.1167,
        "longitude": 94.3667,
        "road_name": "NH-702",
        "confidence": 0.95
    }
    res = client.post("/api/v1/digital-twin/events/incident", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["incident_id"] == "INC-API-101"
    assert "direct_impact" in data
    assert "connectivity_impact" in data
    assert "network_resilience" in data


def test_digital_twin_simulate_road_failure_endpoint():
    payload = {"road_id_or_edge_id": "NH-702"}
    res = client.post("/api/v1/digital-twin/simulate/road-failure", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["simulated_road_id"] == "NH-702"
    assert "network_resilience_after" in data


def test_digital_twin_resilience_endpoint():
    res = client.get("/api/v1/digital-twin/resilience")
    assert res.status_code == 200
    data = res.json()
    assert "resilience_after" in data


def test_digital_twin_criticality_endpoint():
    res = client.get("/api/v1/digital-twin/criticality")
    assert res.status_code == 200
    data = res.json()
    assert "edge_criticality_score" in data


def test_digital_twin_isolated_nodes_endpoint():
    res = client.get("/api/v1/digital-twin/isolated-nodes")
    assert res.status_code == 200
    data = res.json()
    assert "isolated_nodes" in data


def test_digital_twin_supply_gaps_endpoint():
    res = client.get("/api/v1/digital-twin/supply-gaps")
    assert res.status_code == 200
    data = res.json()
    assert "supply_gap_probability" in data


def test_digital_twin_recommend_intervention_endpoint():
    payload = {"road_id": "NH-702"}
    res = client.post("/api/v1/digital-twin/recommend-intervention", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert isinstance(data, list)
    assert len(data) > 0
    assert "utility_score" in data[0]
