from fastapi import APIRouter, HTTPException, Query, Body, Path
from fastapi.responses import StreamingResponse
from typing import Dict, List, Any, Optional
from pydantic import BaseModel, Field

from app.digital_twin.graph.graph_manager import GraphManager
from app.digital_twin.adapters.feature1_adapter import Feature1IncidentAdapter
from app.digital_twin.cascade.cascade_engine import CascadeImpactEngine
from app.digital_twin.simulation.what_if_engine import WhatIfSimulationEngine
from app.digital_twin.simulation.recovery_engine import RecoverySimulationEngine
from app.digital_twin.models.state import DigitalTwinState
from app.digital_twin.models.impact import (
    CascadeImpactResult, CriticalityAnalysis, NetworkResilienceScore,
    SupplyImpact, VehicleImpact, InterventionRecommendation
)
from app.digital_twin.providers.vehicle_gps_simulator import VehicleGPSSimulator
from app.digital_twin.providers.supply_inventory_engine import SupplyInventoryEngine
from app.digital_twin.providers.sse_stream import broadcaster

router = APIRouter(prefix="/digital-twin", tags=["Digital Twin & Cascading Impact Engine"])

# Global Service Instances
adapter = Feature1IncidentAdapter()
cascade_engine = CascadeImpactEngine()
what_if_engine = WhatIfSimulationEngine()
recovery_engine = RecoverySimulationEngine()

# Live Vehicle & Supply Engines
vehicle_simulator = VehicleGPSSimulator(tick_interval_seconds=5.0, simulation_speed_x=60.0)
supply_engine = SupplyInventoryEngine()

# Initialize background services with default graph snapshot
_gm = GraphManager.get_instance()
_G, _nodes, _edges = _gm.get_live_graph_snapshot()
vehicle_simulator.start(_G, _nodes, _edges)
supply_engine.initialize(list(_nodes.keys()))


# ── REQUEST MODELS ───────────────────────────────────────────────────────────
class IncidentEventRequest(BaseModel):
    incident_id: str = Field(..., example="INC-1024")
    incident_type: str = Field("LANDSLIDE", example="LANDSLIDE")
    severity: str = Field("HIGH", example="HIGH")
    accessibility_status: str = Field("COMPLETELY_BLOCKED", example="COMPLETELY_BLOCKED")
    latitude: Optional[float] = Field(25.1167, example=25.1167)
    longitude: Optional[float] = Field(94.3667, example=94.3667)
    road_name: Optional[str] = Field("NH-702", example="NH-702")
    confidence: float = Field(0.91, example=0.91)
    verification_status: str = Field("VERIFIED", example="VERIFIED")


class WhatIfRequest(BaseModel):
    road_id_or_edge_id: str = Field(..., example="NH-702")


class RecoveryRequest(BaseModel):
    edge_id: str = Field(..., example="EDGE_NODE_IMP_NODE_UKH")


class InterventionRequest(BaseModel):
    incident_id: Optional[str] = None
    road_id: Optional[str] = None


class ModeSwitchRequest(BaseModel):
    mode: str = Field("REAL_GIS", example="REAL_GIS", description="Either 'SYNTHETIC' or 'REAL_GIS'")


class ResupplyRequest(BaseModel):
    node_id: str = Field(..., example="NODE_UKH")
    commodity: str = Field(..., example="MEDICINES")
    quantity_pct: float = Field(50.0, example=50.0)


# ── ENDPOINTS ────────────────────────────────────────────────────────────────

@router.get("/stream", summary="Server-Sent Events (SSE) Live Digital Twin Stream")
async def sse_stream():
    """
    Real-time Server-Sent Events (SSE) connection streaming network updates,
    vehicle telemetry, supply alerts, and incident cascade impacts.
    """
    queue = broadcaster.subscribe()
    return StreamingResponse(broadcaster.event_generator(queue), media_type="text/event-stream")


@router.post("/initialize", response_model=Dict[str, Any], summary="Reinitialize Digital Twin Network State")
def initialize_digital_twin():
    """Resets the live digital twin graph to default baseline state."""
    gm = GraphManager.get_instance()
    gm.reset_to_default()
    G, nodes, edges = gm.get_live_graph_snapshot()
    vehicle_simulator.initialize_vehicles(G, nodes, edges)
    supply_engine.initialize(list(nodes.keys()))
    state = gm.get_state()

    broadcaster.broadcast("NETWORK_INITIALIZED", {"state": state.model_dump()})

    return {
        "status": "INITIALIZED",
        "message": "Digital Twin network graph reinitialized successfully.",
        "state": state.model_dump()
    }


@router.post("/mode", response_model=Dict[str, Any], summary="Switch Network Topology Mode (REAL_GIS vs SYNTHETIC)")
def switch_network_mode(payload: ModeSwitchRequest = Body(...)):
    """
    Switches between SYNTHETIC_DATA_MODE and REAL_GIS_DATA_MODE (authentic 22 NER district GIS topology).
    """
    gm = GraphManager.get_instance()
    gm.reinitialize_with_mode(payload.mode)
    G, nodes, edges = gm.get_live_graph_snapshot()

    vehicle_simulator.start(G, nodes, edges)
    supply_engine.initialize(list(nodes.keys()))

    state = gm.get_state()
    broadcaster.broadcast("MODE_SWITCHED", {"mode": payload.mode, "data_mode": state.data_mode})

    return {
        "status": "MODE_SWITCHED",
        "mode": payload.mode,
        "data_mode": state.data_mode,
        "total_nodes": len(nodes),
        "total_edges": len(edges),
        "message": f"Digital Twin reinitialized in {state.data_mode}"
    }


@router.get("/state", response_model=DigitalTwinState, summary="Get Current Digital Twin Network State")
def get_digital_twin_state():
    """Returns the current state of the live digital twin logistics network."""
    gm = GraphManager.get_instance()
    return gm.get_state()


@router.post("/events/incident", response_model=CascadeImpactResult, summary="Process Feature 1 Incident into Digital Twin")
def process_incident_event(payload: IncidentEventRequest = Body(...)):
    """
    Ingests a verified Feature 1 incident, spatially matches it to the logistics network,
    updates the digital twin, triggers cascading impact evaluation, and notifies live vehicles.
    """
    inc_data = payload.model_dump()
    event, match_res = adapter.process_feature1_incident(inc_data)

    matched_edge_id = match_res.get("matched_edge_id")
    result = cascade_engine.analyze_incident_impact(
        incident_id=payload.incident_id,
        matched_edge_id=matched_edge_id
    )

    # Notify vehicle simulator & emergency supply engine
    gm = GraphManager.get_instance()
    G, nodes, edges = gm.get_live_graph_snapshot()
    vehicle_simulator.update_network(G, edges)

    if matched_edge_id and matched_edge_id in edges:
        edge = edges[matched_edge_id]
        supply_engine.activate_emergency_spike(edge.target_node, ["MEDICINES", "FOOD_GRAIN"])

    # Broadcast via SSE
    broadcaster.broadcast("INCIDENT_PROCESSED", {
        "incident_id": payload.incident_id,
        "matched_edge_id": matched_edge_id,
        "accessibility_status": result.travel_time_impact.accessibility_status,
        "isolated_nodes_count": result.connectivity_impact.total_isolated_nodes_count
    })

    return result


@router.get("/impact/{incident_id}", response_model=CascadeImpactResult, summary="Get Cascading Impact Analysis for Incident")
def get_incident_impact(incident_id: str = Path(..., description="ID of the incident")):
    """Retrieves full cascading impact intelligence report for a specified incident."""
    gm = GraphManager.get_instance()
    inc = gm.get_incident(incident_id)
    if not inc:
        raise HTTPException(
            status_code=404,
            detail=f"Incident '{incident_id}' is not registered in the Digital Twin. Submit it through /events/incident first."
        )

    _, match_res = adapter.process_feature1_incident(inc)
    matched_edge_id = match_res.get("matched_edge_id")

    return cascade_engine.analyze_incident_impact(
        incident_id=incident_id,
        matched_edge_id=matched_edge_id
    )


@router.post("/simulate/road-failure", response_model=Dict[str, Any], summary="Counterfactual What-If Road Failure Simulation")
def simulate_road_failure(payload: WhatIfRequest = Body(...)):
    """
    Simulates a road corridor failure on an isolated temporary graph copy.
    Calculates BEFORE vs AFTER impact metrics without mutating the live graph.
    """
    return what_if_engine.simulate_road_failure(payload.road_id_or_edge_id)


@router.post("/simulate/recovery", response_model=Dict[str, Any], summary="Progressive Timeline Recovery Simulation")
def simulate_recovery(payload: RecoveryRequest = Body(...)):
    """Simulates progressive timeline recovery (0h, 2h, 5h, 8h) for a disrupted road segment."""
    return recovery_engine.simulate_recovery_timeline(payload.edge_id)


@router.get("/criticality", response_model=CriticalityAnalysis, summary="Get Road Criticality Analysis")
def get_criticality(edge_id: Optional[str] = Query(None, description="Edge ID to analyze")):
    """Calculates betweenness centrality, articulation point / bridge status, and criticality score."""
    gm = GraphManager.get_instance()
    G, nodes_dict, edges_dict = gm.get_live_graph_snapshot()
    target_edge = edge_id or (list(edges_dict.keys())[0] if edges_dict else None)
    return cascade_engine.criticality_engine.analyze_edge_criticality(target_edge, G, nodes_dict, edges_dict)


@router.get("/resilience", response_model=NetworkResilienceScore, summary="Get Network Resilience Score")
def get_resilience():
    """Calculates the composite 0-100 Network Resilience Score across connectivity, redundancy, healthcare, and supply."""
    gm = GraphManager.get_instance()
    G, nodes_dict, edges_dict = gm.get_live_graph_snapshot()
    return cascade_engine.resilience_engine.calculate_resilience(G, nodes_dict, edges_dict)


@router.get("/isolated-nodes", response_model=Dict[str, Any], summary="Get Currently Isolated Nodes & Villages")
def get_isolated_nodes():
    """Lists logistics nodes, villages, hospitals, and districts currently disconnected from the main network."""
    gm = GraphManager.get_instance()
    state = gm.get_state()
    nodes = gm.get_nodes()

    isolated_details = [
        {
            "node_id": n_id,
            "name": nodes[n_id].name,
            "type": nodes[n_id].node_type.value,
            "district": nodes[n_id].district,
            "population_served": nodes[n_id].population_served
        }
        for n_id in state.isolated_nodes if n_id in nodes
    ]

    return {
        "isolated_nodes_count": len(state.isolated_nodes),
        "isolated_nodes": state.isolated_nodes,
        "details": isolated_details,
        "data_mode": state.data_mode
    }


# ── VEHICLE TRACKING ENDPOINTS (PRIORITY 3) ──────────────────────────────────

@router.get("/vehicles", response_model=Dict[str, Any], summary="Get Live GPS Telemetry for All Vehicles")
def get_live_vehicles():
    """Returns real-time GPS telemetry, edge progress, cargo metadata, and reroute status for all vehicles."""
    vehicles = vehicle_simulator.get_all_vehicles()
    emergency_count = sum(1 for v in vehicles if v["is_emergency"])
    rerouted_count = sum(1 for v in vehicles if v["status"] == "REROUTING" or v["rerouted_at"])

    return {
        "total_vehicles": len(vehicles),
        "emergency_vehicles_count": emergency_count,
        "rerouted_vehicles_count": rerouted_count,
        "vehicles": vehicles
    }


@router.get("/vehicles/{vehicle_id}", response_model=Dict[str, Any], summary="Get Live GPS Telemetry for Single Vehicle")
def get_vehicle_by_id(vehicle_id: str = Path(..., example="VH-NER-001")):
    """Returns detailed telemetry and alert log for a single vehicle."""
    v = vehicle_simulator.get_vehicle(vehicle_id)
    if not v:
        raise HTTPException(status_code=404, detail=f"Vehicle '{vehicle_id}' not found.")
    return v


# ── SUPPLY INVENTORY ENDPOINTS (PRIORITY 4) ──────────────────────────────────

@router.get("/supply/inventory", response_model=Dict[str, Any], summary="Get Real-Time Supply Inventory & Depletion Countdowns")
def get_supply_inventory(node_id: Optional[str] = Query(None, description="Optional node_id filter")):
    """Returns commodity inventory levels, depletion countdown hours, and stockout alerts."""
    supply_engine.tick()
    if node_id:
        stocks = supply_engine.get_node_stocks(node_id)
        if stocks is None:
            raise HTTPException(status_code=404, detail=f"Node '{node_id}' not found in inventory.")
        return {"node_id": node_id, "stocks": stocks}

    summary = supply_engine.get_network_supply_summary()
    critical_alerts = supply_engine.get_critical_alerts()
    all_stocks = supply_engine.get_all_stocks()

    return {
        "summary": summary,
        "critical_alerts_count": len(critical_alerts),
        "critical_alerts": critical_alerts,
        "all_node_stocks": all_stocks
    }


@router.post("/supply/resupply", response_model=Dict[str, Any], summary="Apply Supply Emergency Resupply Action")
def apply_resupply(payload: ResupplyRequest = Body(...)):
    """Applies an emergency resupply quantity to a specific node and commodity."""
    supply_engine.apply_resupply(payload.node_id, payload.commodity, payload.quantity_pct)
    stocks = supply_engine.get_node_stocks(payload.node_id)
    
    broadcaster.broadcast("RESUPPLY_APPLIED", {
        "node_id": payload.node_id,
        "commodity": payload.commodity,
        "quantity_pct": payload.quantity_pct
    })

    return {
        "status": "SUCCESS",
        "message": f"Resupplied +{payload.quantity_pct}% of {payload.commodity} to node {payload.node_id}",
        "updated_stocks": stocks
    }


@router.get("/supply-gaps", response_model=SupplyImpact, summary="Get Supply Gap & Depletion Analysis")
def get_supply_gaps():
    """Evaluates supply gaps, commodity depletion risks, and logistics flow delays."""
    gm = GraphManager.get_instance()
    G, nodes_dict, edges_dict = gm.get_live_graph_snapshot()
    state = gm.get_state()
    tt_imp = cascade_engine.travel_time_engine.calculate_travel_time_impact(G, nodes_dict, edges_dict)
    return cascade_engine.supply_gap_engine.evaluate_supply_gaps(nodes_dict, edges_dict, state.isolated_nodes, tt_imp)


@router.get("/vehicle-impact", response_model=VehicleImpact, summary="Get Vehicle Impact & Rerouting Analysis")
def get_vehicle_impact(edge_id: Optional[str] = Query(None, description="Edge ID to filter vehicle impacts")):
    """Analyzes freight trucks, trapped emergency vehicles, and rerouting requirements."""
    gm = GraphManager.get_instance()
    edges_dict = gm.get_edges()
    return cascade_engine.vehicle_impact_engine.evaluate_vehicle_impacts(edge_id, edges_dict)


@router.post("/recommend-intervention", response_model=List[InterventionRecommendation], summary="Generate & Rank Recommended Interventions")
def recommend_intervention(payload: InterventionRequest = Body(...)):
    """Evaluates multi-objective emergency response options and returns ranked actionable recommendations."""
    gm = GraphManager.get_instance()
    G, nodes_dict, edges_dict = gm.get_live_graph_snapshot()
    state = gm.get_state()
    tt_imp = cascade_engine.travel_time_engine.calculate_travel_time_impact(G, nodes_dict, edges_dict)

    matched_edge_id = None
    if payload.road_id:
        for e_id, e in edges_dict.items():
            if e.road_id == payload.road_id or e_id == payload.road_id:
                matched_edge_id = e_id
                break

    sup_imp = cascade_engine.supply_gap_engine.evaluate_supply_gaps(nodes_dict, edges_dict, state.isolated_nodes, tt_imp)
    veh_imp = cascade_engine.vehicle_impact_engine.evaluate_vehicle_impacts(matched_edge_id, edges_dict)

    sim_impact = cascade_engine.analyze_incident_impact(
        incident_id=payload.incident_id or "INC-CURRENT",
        matched_edge_id=matched_edge_id
    )

    return cascade_engine.intervention_optimizer.optimize_interventions(
        matched_edge_id=matched_edge_id,
        isolated_nodes=state.isolated_nodes,
        vehicle_impact=veh_imp,
        supply_impact=sup_imp,
        facility_impact=sim_impact.facility_impact,
        nodes_dict=nodes_dict,
        edges_dict=edges_dict
    )
