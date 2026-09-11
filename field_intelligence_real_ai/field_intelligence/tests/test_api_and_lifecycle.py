from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health_endpoint(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "HEALTHY"

def test_execute_scenario_1_text_gps(client):
    res = client.post("/api/v1/scenarios/scenario_1/execute")
    assert res.status_code == 200
    data = res.json()
    assert data["scenario"] == "Scenario 1: Text + GPS Report"
    assert data["result"]["incident"]["severity"] in ["HIGH", "CRITICAL"]

def test_list_incidents_api(client):
    client.post("/api/v1/scenarios/scenario_1/execute")
    res = client.get("/api/v1/incidents")
    assert res.status_code == 200
    incidents = res.json()
    assert isinstance(incidents, list)
    assert len(incidents) > 0

def test_duplicate_detection_scenario_6(client):
    # Scenario 1 creates the initial incident on NH-13
    client.post("/api/v1/scenarios/scenario_1/execute")

    # Scenario 6 submits a second report 35m away on the same corridor
    res = client.post("/api/v1/scenarios/scenario_6/execute")
    assert res.status_code == 200
    data = res.json()
    assert data["result"]["duplicate_result"]["is_duplicate"] is True
    assert data["result"]["duplicate_result"]["decision"] == "MERGE_WITH_EXISTING"

def test_resolve_incident_api(client):
    # Execute scenario 1 first to create an incident in fresh test DB
    client.post("/api/v1/scenarios/scenario_1/execute")
    inc_res = client.get("/api/v1/incidents")
    incidents = inc_res.json()
    target_id = incidents[0]["incident_id"]

    res = client.post(f"/api/v1/incidents/{target_id}/resolve?note=Road+cleared+by+BRO")
    assert res.status_code == 200
    data = res.json()
    assert data["incident"]["status"] == "RESOLVED"
    assert data["incident"]["accessibility_status"] == "FULLY_ACCESSIBLE"

