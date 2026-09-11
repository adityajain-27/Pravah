import pytest
import math
import json
from fastapi.testclient import TestClient
import networkx as nx

from app.main import app
from app.digital_twin.graph.graph_manager import GraphManager
from app.digital_twin.models.edge import RoadStatus
from app.digital_twin.models.impact import TravelTimeImpact, DirectImpact
from app.digital_twin.cascade.travel_time import TravelTimeEngine
from app.digital_twin.providers.gis_ner_provider import build_real_ner_network
from app.digital_twin.providers.road_provider import RealNERGISNetworkProvider
from app.digital_twin.providers.vehicle_gps_simulator import VehicleGPSSimulator, VehicleState, VEHICLE_CATALOG
from app.digital_twin.providers.supply_inventory_engine import SupplyInventoryEngine, CommodityStock
from app.digital_twin.providers.sse_stream import EventBroadcaster


client = TestClient(app)


# ── PRIORITY 1 TESTS: INF SANITIZATION ────────────────────────────────────────

def test_travel_time_inf_sanitization():
    """Verify that completely blocking network returns None (not inf) for JSON safety."""
    gm = GraphManager.get_instance()
    gm.reset_to_default()
    G, nodes, edges = gm.get_live_graph_snapshot()

    # Block all edges to force unreachable state
    for e in edges.values():
        e.current_status = RoadStatus.COMPLETELY_BLOCKED

    engine = TravelTimeEngine()
    tt_imp = engine.calculate_travel_time_impact(G, nodes, edges)

    assert tt_imp.accessibility_status == "UNREACHABLE"
    assert tt_imp.new_travel_time_avg_min is None
    assert tt_imp.avg_delay_minutes is None

    # Verify JSON serialization does not raise ValueError/OverflowError
    json_bytes = tt_imp.model_dump_json()
    assert "null" in json_bytes
    assert "inf" not in json_bytes.lower()


def test_direct_impact_inf_sanitization():
    """Verify DirectImpact converts float('inf') multiplier to None."""
    imp = DirectImpact(
        status_after="COMPLETELY_BLOCKED",
        travel_time_multiplier=float("inf")
    )
    assert imp.travel_time_multiplier is None
    dumped = json.loads(imp.model_dump_json())
    assert dumped["travel_time_multiplier"] is None


# ── PRIORITY 2 TESTS: REAL NER GIS NETWORK ───────────────────────────────────

def test_real_ner_gis_network_provider():
    """Verify authentic 22 district node NER network data."""
    G, nodes, edges = build_real_ner_network()

    assert len(nodes) == 22
    assert len(edges) > 35  # Bi-directional corridors

    # Check key district nodes present
    assert "NODE_GHY" in nodes  # Guwahati
    assert "NODE_SHL" in nodes  # Shillong
    assert "NODE_KHM" in nodes  # Kohima
    assert "NODE_IMP" in nodes  # Imphal
    assert "NODE_AIZ" in nodes  # Aizawl
    assert "NODE_TWG" in nodes  # Tawang
    assert "NODE_GTK" in nodes  # Gangtok

    # Verify real coordinates
    assert nodes["NODE_TWG"].latitude == 27.5859
    assert nodes["NODE_TWG"].longitude == 91.8675
    assert nodes["NODE_TWG"].district == "Tawang"

    provider = RealNERGISNetworkProvider()
    assert provider.get_data_mode() == "REAL_GIS_DATA_MODE"


# ── PRIORITY 3 TESTS: LIVE VEHICLE GPS SIMULATOR ─────────────────────────────

def test_vehicle_gps_simulator():
    """Verify vehicle GPS telemetry tracking and dynamic rerouting."""
    G, nodes, edges = build_real_ner_network()
    sim = VehicleGPSSimulator(tick_interval_seconds=0.1, simulation_speed_x=60.0)
    sim.initialize_vehicles(G, nodes, edges)

    vehicles = sim.get_all_vehicles()
    assert len(vehicles) >= 5

    target_v = sim.get_vehicle("VH-NER-001")
    assert target_v is not None
    assert target_v["cargo_type"] == "MEDICAL_SUPPLIES"
    assert target_v["origin"] == "NODE_GHY"

    # Simulate road blockage on current path to test rerouting
    first_edge = f"EDGE_{target_v['remaining_path'][0]}_{target_v['remaining_path'][1]}"
    edges[first_edge].current_status = RoadStatus.COMPLETELY_BLOCKED

    sim.update_network(G, edges)
    updated_v = sim.get_vehicle("VH-NER-001")
    # Vehicle should either reroute or alert
    assert updated_v["status"] in ("EN_ROUTE", "REROUTING", "REROUTE_FAILED")


# ── PRIORITY 4 TESTS: DYNAMIC SUPPLY INVENTORY DEPLETION ─────────────────────

def test_supply_inventory_depletion():
    """Verify supply stock consumption, depletion countdown, and emergency resupply."""
    engine = SupplyInventoryEngine()
    engine.initialize(["NODE_UKH", "NODE_TWG"])

    # Check initial stocks
    ukh_stocks = engine.get_node_stocks("NODE_UKH")
    assert ukh_stocks is not None
    assert "MEDICINES" in ukh_stocks
    initial_pct = ukh_stocks["MEDICINES"]["stock_pct"]

    # Tick 1 simulation hour
    engine.tick()
    after_stocks = engine.get_node_stocks("NODE_UKH")
    assert after_stocks["MEDICINES"]["stock_pct"] < initial_pct

    # Test emergency spike
    engine.activate_emergency_spike("NODE_UKH", ["MEDICINES"])
    spiked_stocks = engine.get_node_stocks("NODE_UKH")
    assert spiked_stocks["MEDICINES"]["effective_consumption_rate_per_day"] > 10.0

    # Test resupply action
    engine.apply_resupply("NODE_UKH", "MEDICINES", 40.0)
    resupplied_stocks = engine.get_node_stocks("NODE_UKH")
    assert resupplied_stocks["MEDICINES"]["stock_pct"] > after_stocks["MEDICINES"]["stock_pct"]


# ── PRIORITY 5 TESTS: SSE EVENT STREAM BROADCASTER ───────────────────────────

def test_sse_stream_broadcaster():
    """Verify SSE broadcaster message queue delivery."""
    bc = EventBroadcaster()
    queue = bc.subscribe()

    bc.broadcast("TEST_EVENT", {"status": "OK", "count": 42})
    msg = queue.get_nowait()

    assert "TEST_EVENT" in msg
    assert '"count": 42' in msg

    bc.unsubscribe(queue)


# ── FASTAPI ENDPOINT INTEGRATION TESTS ───────────────────────────────────────

def test_mode_switch_api():
    """Test POST /digital-twin/mode toggling network mode."""
    res = client.post("/api/v1/digital-twin/mode", json={"mode": "REAL_GIS"})
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "MODE_SWITCHED"
    assert data["data_mode"] == "REAL_GIS_DATA_MODE"
    assert data["total_nodes"] == 22


def test_vehicles_api():
    """Test GET /digital-twin/vehicles endpoint."""
    res = client.get("/api/v1/digital-twin/vehicles")
    assert res.status_code == 200
    data = res.json()
    assert "total_vehicles" in data
    assert len(data["vehicles"]) >= 5


def test_supply_inventory_api():
    """Test GET /digital-twin/supply/inventory and POST /digital-twin/supply/resupply."""
    res = client.get("/api/v1/digital-twin/supply/inventory")
    assert res.status_code == 200
    data = res.json()
    assert "summary" in data

    resupply_res = client.post("/api/v1/digital-twin/supply/resupply", json={
        "node_id": "NODE_UKH",
        "commodity": "MEDICINES",
        "quantity_pct": 25.0
    })
    assert resupply_res.status_code == 200
    r_data = resupply_res.json()
    assert r_data["status"] == "SUCCESS"
