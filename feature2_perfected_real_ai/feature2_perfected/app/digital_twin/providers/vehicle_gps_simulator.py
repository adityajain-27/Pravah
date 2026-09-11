"""
Live Vehicle GPS Movement & Rerouting Simulator (Priority 3).

Provides a realistic simulation of NER logistics vehicles, each with:
- GPS trajectory along edges of the real NER network
- Live position interpolation (lat/lon along road segments)
- Automatic disruption detection and rerouting when an edge is blocked
- Cargo metadata (type, volume, weight, emergency flag)
- Vehicle telemetry history for audit/playback
"""

import time
import math
import threading
import copy
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple, Any
import networkx as nx

from app.digital_twin.models.node import LogisticsNode
from app.digital_twin.models.edge import LogisticsEdge, RoadStatus


def _interpolate(lat1: float, lon1: float, lat2: float, lon2: float, frac: float) -> Tuple[float, float]:
    """Linearly interpolate between two geographic coordinates."""
    return round(lat1 + (lat2 - lat1) * frac, 6), round(lon1 + (lon2 - lon1) * frac, 6)


def _haversine_km(lat1, lon1, lat2, lon2) -> float:
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


VEHICLE_CATALOG = [
    {
        "vehicle_id": "VH-NER-001",
        "license_plate": "AS-01-EA-7842",
        "vehicle_type": "HEAVY_TRUCK",
        "cargo_type": "MEDICAL_SUPPLIES",
        "cargo_description": "Essential Medicines, Blood Bags, IV Fluids",
        "cargo_weight_kg": 4500.0,
        "is_emergency": True,
        "origin": "NODE_GHY",
        "destination": "NODE_IMP",
        "speed_kmph": 45.0,
        "operator": "NRHM Assam Medical Logistics",
    },
    {
        "vehicle_id": "VH-NER-002",
        "license_plate": "MN-01-BA-3310",
        "vehicle_type": "LIGHT_TRUCK",
        "cargo_type": "FOOD_GRAIN",
        "cargo_description": "FCI Rice, Wheat Allocation — PDS Distribution",
        "cargo_weight_kg": 3200.0,
        "is_emergency": False,
        "origin": "NODE_SIL",
        "destination": "NODE_AIZ",
        "speed_kmph": 38.0,
        "operator": "FCI Mizoram State Agency",
    },
    {
        "vehicle_id": "VH-NER-003",
        "license_plate": "AR-01-CA-9921",
        "vehicle_type": "AMBULANCE",
        "cargo_type": "PATIENT_TRANSFER",
        "cargo_description": "Critical Patient — Referral from PHC to Itanagar",
        "cargo_weight_kg": 120.0,
        "is_emergency": True,
        "origin": "NODE_YNG",
        "destination": "NODE_ITA",
        "speed_kmph": 55.0,
        "operator": "Arunachal SDRF Medical Wing",
    },
    {
        "vehicle_id": "VH-NER-004",
        "license_plate": "NL-01-DA-6654",
        "vehicle_type": "MEDIUM_TRUCK",
        "cargo_type": "DISASTER_RELIEF",
        "cargo_description": "Tarpaulins, Blankets, Drinking Water Pouches",
        "cargo_weight_kg": 2800.0,
        "is_emergency": True,
        "origin": "NODE_DPR",
        "destination": "NODE_MON",
        "speed_kmph": 32.0,
        "operator": "Nagaland SDMA Relief Vehicle",
    },
    {
        "vehicle_id": "VH-NER-005",
        "license_plate": "SK-01-AA-1187",
        "vehicle_type": "LIGHT_VEHICLE",
        "cargo_type": "FUEL",
        "cargo_description": "Diesel fuel for Mangan PHC generator",
        "cargo_weight_kg": 850.0,
        "is_emergency": False,
        "origin": "NODE_GTK",
        "destination": "NODE_MNG",
        "speed_kmph": 28.0,
        "operator": "Sikkim State Petroleum Corp",
    },
    {
        "vehicle_id": "VH-NER-006",
        "license_plate": "ML-04-EA-5501",
        "vehicle_type": "HEAVY_TRUCK",
        "cargo_type": "CONSTRUCTION_MATERIAL",
        "cargo_description": "Cement, Steel for NH-44 Road Restoration",
        "cargo_weight_kg": 6000.0,
        "is_emergency": False,
        "origin": "NODE_GHY",
        "destination": "NODE_SHL",
        "speed_kmph": 35.0,
        "operator": "BRO Road Construction Contract",
    },
]


class VehicleState:
    """Live GPS state for a single vehicle."""

    def __init__(self, spec: Dict, nodes: Dict[str, LogisticsNode], G: nx.DiGraph):
        self.vehicle_id = spec["vehicle_id"]
        self.license_plate = spec["license_plate"]
        self.vehicle_type = spec["vehicle_type"]
        self.cargo_type = spec["cargo_type"]
        self.cargo_description = spec["cargo_description"]
        self.cargo_weight_kg = spec["cargo_weight_kg"]
        self.is_emergency = spec["is_emergency"]
        self.origin = spec["origin"]
        self.destination = spec["destination"]
        self.speed_kmph = spec["speed_kmph"]
        self.operator = spec["operator"]

        self.status = "EN_ROUTE"      # EN_ROUTE | REROUTING | STOPPED | ARRIVED | REROUTE_FAILED
        self.current_lat = 0.0
        self.current_lon = 0.0
        self.current_edge: Optional[str] = None
        self.edge_progress: float = 0.0   # 0.0 → 1.0 along current edge
        self.remaining_path: List[str] = []   # node ids
        self.completed_path: List[str] = []
        self.distance_covered_km: float = 0.0
        self.distance_total_km: float = 0.0
        self.eta_minutes: Optional[float] = None
        self.alerts: List[str] = []
        self.telemetry_history: List[Dict] = []
        self.rerouted_at: Optional[str] = None
        self.last_update = datetime.now(timezone.utc).isoformat()
        self._lock = threading.Lock()

        # Initialise path
        self._nodes = nodes
        self._compute_initial_path(G)

    def _compute_initial_path(self, G: nx.DiGraph):
        try:
            path = nx.dijkstra_path(G, self.origin, self.destination, weight="weight")
            self.remaining_path = path
            self.completed_path = [path[0]]
            self._recalculate_total_distance(G)
            src_node = self._nodes.get(path[0])
            if src_node:
                self.current_lat = src_node.latitude
                self.current_lon = src_node.longitude
        except (nx.NetworkXNoPath, nx.NodeNotFound):
            self.status = "REROUTE_FAILED"
            self.remaining_path = []

    def _recalculate_total_distance(self, G: nx.DiGraph):
        total = 0.0
        for i in range(len(self.remaining_path) - 1):
            u, v = self.remaining_path[i], self.remaining_path[i + 1]
            if G.has_edge(u, v):
                total += G[u][v].get("distance_km", 0.0)
        self.distance_total_km = total

    def advance(self, delta_time_seconds: float, G: nx.DiGraph, edges: Dict[str, LogisticsEdge]):
        """Step the vehicle forward in time."""
        with self._lock:
            if self.status in ("ARRIVED", "REROUTE_FAILED", "STOPPED"):
                return

            if len(self.remaining_path) < 2:
                self.status = "ARRIVED"
                return

            src_id = self.remaining_path[0]
            tgt_id = self.remaining_path[1]

            # Check if current edge is blocked
            edge_key = f"EDGE_{src_id}_{tgt_id}"
            if edge_key in edges and edges[edge_key].current_status == RoadStatus.COMPLETELY_BLOCKED:
                self._attempt_reroute(G, edges)
                return

            src_node = self._nodes.get(src_id)
            tgt_node = self._nodes.get(tgt_id)
            if not src_node or not tgt_node:
                return

            edge_dist = _haversine_km(src_node.latitude, src_node.longitude,
                                      tgt_node.latitude, tgt_node.longitude)
            edge_dist = max(edge_dist, 1.0)

            # Advance along edge
            advance_km = (self.speed_kmph * delta_time_seconds) / 3600.0
            self.edge_progress += advance_km / edge_dist
            self.distance_covered_km += advance_km

            if self.edge_progress >= 1.0:
                # Reached next node
                self.edge_progress = 0.0
                self.completed_path.append(tgt_id)
                self.remaining_path.pop(0)
                self.current_lat = tgt_node.latitude
                self.current_lon = tgt_node.longitude
                self.current_edge = None

                if len(self.remaining_path) < 2:
                    self.status = "ARRIVED"
            else:
                # Interpolate position
                self.current_lat, self.current_lon = _interpolate(
                    src_node.latitude, src_node.longitude,
                    tgt_node.latitude, tgt_node.longitude,
                    self.edge_progress
                )
                self.current_edge = edge_key

            # Update ETA
            remaining_dist = self.distance_total_km - self.distance_covered_km
            self.eta_minutes = round((remaining_dist / max(0.1, self.speed_kmph)) * 60.0, 1) if remaining_dist > 0 else 0.0
            self.last_update = datetime.now(timezone.utc).isoformat()

    def _attempt_reroute(self, G: nx.DiGraph, edges: Dict[str, LogisticsEdge]):
        """Try to reroute from current node when edge is blocked."""
        if not self.remaining_path:
            return
        current_pos = self.remaining_path[0]
        dest = self.destination
        # Build unblocked subgraph
        G_sub = nx.DiGraph()
        for n in G.nodes():
            G_sub.add_node(n)
        for e_id, e in edges.items():
            if e.current_status != RoadStatus.COMPLETELY_BLOCKED and G.has_edge(e.source_node, e.target_node):
                G_sub.add_edge(e.source_node, e.target_node,
                               weight=G[e.source_node][e.target_node].get("weight", 1.0))

        try:
            new_path = nx.dijkstra_path(G_sub, current_pos, dest, weight="weight")
            self.remaining_path = new_path
            self.edge_progress = 0.0
            self.status = "EN_ROUTE"
            self.rerouted_at = datetime.now(timezone.utc).isoformat()
            self.alerts.append(f"REROUTED at {current_pos} → new path via {new_path[1] if len(new_path) > 1 else dest}")
        except (nx.NetworkXNoPath, nx.NodeNotFound):
            self.status = "REROUTE_FAILED"
            self.alerts.append(f"REROUTE_FAILED: No path from {current_pos} to {dest} — all routes blocked")

    def to_dict(self) -> Dict:
        with self._lock:
            return {
                "vehicle_id": self.vehicle_id,
                "license_plate": self.license_plate,
                "vehicle_type": self.vehicle_type,
                "cargo_type": self.cargo_type,
                "cargo_description": self.cargo_description,
                "cargo_weight_kg": self.cargo_weight_kg,
                "is_emergency": self.is_emergency,
                "operator": self.operator,
                "origin": self.origin,
                "destination": self.destination,
                "status": self.status,
                "current_lat": self.current_lat,
                "current_lon": self.current_lon,
                "current_edge": self.current_edge,
                "edge_progress_pct": round(self.edge_progress * 100.0, 1),
                "distance_covered_km": round(self.distance_covered_km, 2),
                "distance_total_km": round(self.distance_total_km, 2),
                "progress_pct": round(min(100.0, self.distance_covered_km / max(0.1, self.distance_total_km) * 100.0), 1),
                "eta_minutes": self.eta_minutes,
                "remaining_path": self.remaining_path,
                "completed_path": self.completed_path,
                "rerouted_at": self.rerouted_at,
                "alerts": self.alerts[-5:],   # last 5 alerts only
                "last_update": self.last_update
            }


class VehicleGPSSimulator:
    """
    Manages and advances all NER logistics vehicles on the network.
    Ticks at a configurable real-time rate. Thread-safe.
    """

    def __init__(self, tick_interval_seconds: float = 5.0, simulation_speed_x: float = 60.0):
        """
        tick_interval_seconds: wall-clock seconds between ticks.
        simulation_speed_x: how many simulated seconds each tick represents.
        e.g. 60x means each 5-sec real tick = 5 min sim time.
        """
        self.tick_interval = tick_interval_seconds
        self.sim_speed_x = simulation_speed_x
        self.vehicles: Dict[str, VehicleState] = {}
        self._lock = threading.Lock()
        self._running = False
        self._thread: Optional[threading.Thread] = None

    def initialize_vehicles(self, G: nx.DiGraph, nodes: Dict[str, LogisticsNode], edges: Dict[str, LogisticsEdge]):
        with self._lock:
            self.vehicles = {}
            for spec in VEHICLE_CATALOG:
                # Only add vehicle if both nodes exist in current graph
                if spec["origin"] in nodes and spec["destination"] in nodes:
                    v = VehicleState(spec, nodes, G)
                    self.vehicles[v.vehicle_id] = v

    def start(self, G: nx.DiGraph, nodes: Dict[str, LogisticsNode], edges: Dict[str, LogisticsEdge]):
        self.initialize_vehicles(G, nodes, edges)
        self._G = G
        self._nodes = nodes
        self._edges = edges
        if not self._running:
            self._running = True
            self._thread = threading.Thread(target=self._run_loop, daemon=True)
            self._thread.start()

    def stop(self):
        self._running = False

    def _run_loop(self):
        while self._running:
            time.sleep(self.tick_interval)
            self._tick()

    def _tick(self):
        delta_sim_seconds = self.tick_interval * self.sim_speed_x
        with self._lock:
            for v in self.vehicles.values():
                v.advance(delta_sim_seconds, self._G, self._edges)

    def update_network(self, G: nx.DiGraph, edges: Dict[str, LogisticsEdge]):
        """Call when road network changes (incident applied)."""
        with self._lock:
            self._G = G
            self._edges = edges
            # Force rerouting check for all vehicles
            for v in self.vehicles.values():
                if v.status == "EN_ROUTE" and len(v.remaining_path) >= 2:
                    src = v.remaining_path[0]
                    tgt = v.remaining_path[1]
                    edge_key = f"EDGE_{src}_{tgt}"
                    if edge_key in edges and edges[edge_key].current_status == RoadStatus.COMPLETELY_BLOCKED:
                        v._attempt_reroute(G, edges)

    def get_all_vehicles(self) -> List[Dict]:
        with self._lock:
            return [v.to_dict() for v in self.vehicles.values()]

    def get_vehicle(self, vehicle_id: str) -> Optional[Dict]:
        with self._lock:
            v = self.vehicles.get(vehicle_id)
            return v.to_dict() if v else None

    def get_emergency_vehicles(self) -> List[Dict]:
        with self._lock:
            return [v.to_dict() for v in self.vehicles.values() if v.is_emergency]

    def get_vehicles_affected_by_incident(self, blocked_edge_id: str) -> List[Dict]:
        """Return vehicles that are on or would traverse the blocked edge."""
        affected = []
        with self._lock:
            for v in self.vehicles.values():
                if v.current_edge == blocked_edge_id:
                    affected.append(v.to_dict())
                elif blocked_edge_id in [
                    f"EDGE_{v.remaining_path[i]}_{v.remaining_path[i + 1]}"
                    for i in range(len(v.remaining_path) - 1)
                ]:
                    affected.append(v.to_dict())
        return affected
