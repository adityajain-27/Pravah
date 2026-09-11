import threading
import networkx as nx
from typing import Dict, List, Optional, Tuple, Any
from app.digital_twin.models.node import LogisticsNode
from app.digital_twin.models.edge import LogisticsEdge, RoadStatus
from app.digital_twin.models.state import DigitalTwinState
from app.digital_twin.graph.network_builder import build_default_ner_network
from app.digital_twin.graph.snapshots import create_graph_snapshot


class GraphManager:
    """
    Singleton Manager for the live Digital Twin Network Graph.
    Ensures thread safety and non-destructive graph operations.
    """
    _instance = None
    _lock = threading.Lock()

    def __init__(self):
        self._graph, self._nodes, self._edges = build_default_ner_network()
        self._active_incidents: Dict[str, Dict[str, Any]] = {}
        self._data_mode: str = "SYNTHETIC_DATA_MODE"

    @classmethod
    def get_instance(cls) -> "GraphManager":
        with cls._lock:
            if cls._instance is None:
                cls._instance = GraphManager()
            return cls._instance

    def reset_to_default(self):
        with self._lock:
            self._graph, self._nodes, self._edges = build_default_ner_network()
            self._active_incidents.clear()
            self._data_mode = "SYNTHETIC_DATA_MODE"

    def reinitialize_with_mode(self, mode: str = "SYNTHETIC"):
        """
        Switch the active network topology between provider modes.
        mode: "SYNTHETIC" | "REAL_GIS"
        """
        from app.digital_twin.providers.road_provider import get_road_network_provider
        provider = get_road_network_provider(mode)
        with self._lock:
            self._graph, self._nodes, self._edges = provider.load_network()
            self._active_incidents.clear()
            self._data_mode = provider.get_data_mode()

    def get_live_graph_snapshot(self) -> Tuple[nx.DiGraph, Dict[str, LogisticsNode], Dict[str, LogisticsEdge]]:
        """Returns a safe deep copy snapshot of current graph state."""
        with self._lock:
            return create_graph_snapshot(self._graph, self._nodes, self._edges)

    def get_nodes(self) -> Dict[str, LogisticsNode]:
        with self._lock:
            return dict(self._nodes)

    def get_edges(self) -> Dict[str, LogisticsEdge]:
        with self._lock:
            return dict(self._edges)

    def get_state(self) -> DigitalTwinState:
        with self._lock:
            blocked = [e_id for e_id, e in self._edges.items() if e.current_status == RoadStatus.COMPLETELY_BLOCKED]
            degraded = [e_id for e_id, e in self._edges.items() if e.current_status in (RoadStatus.DEGRADED, RoadStatus.PARTIALLY_BLOCKED)]
            
            # Simple connectivity check for isolated nodes
            active_G = self._build_active_nx_graph()
            isolated = [n_id for n_id in self._nodes if active_G.degree(n_id) == 0]

            total_e = len(self._edges)
            open_e = total_e - len(blocked) - (len(degraded) * 0.5)
            health = round(max(0.0, min(100.0, (open_e / max(1, total_e)) * 100.0)), 2)

            return DigitalTwinState(
                active_incidents=list(self._active_incidents.keys()),
                network_health=health,
                blocked_edges=blocked,
                degraded_edges=degraded,
                isolated_nodes=isolated,
                data_mode=self._data_mode,
                total_nodes=len(self._nodes),
                total_edges=total_e
            )

    def update_edge_status(self, edge_id: str, new_status: RoadStatus, capacity: float, incident_id: Optional[str] = None):
        with self._lock:
            if edge_id in self._edges:
                edge = self._edges[edge_id]
                edge.current_status = new_status
                edge.capacity = max(0.0, min(100.0, capacity))
                if incident_id and incident_id not in edge.incident_ids:
                    edge.incident_ids.append(incident_id)
                # Update attributes on the live nx graph
                if self._graph.has_edge(edge.source_node, edge.target_node):
                    edge_data = self._graph[edge.source_node][edge.target_node]
                    if edge_id in edge_data:
                        edge_data[edge_id]["capacity"] = edge.capacity
                        edge_data[edge_id]["current_status"] = new_status.value
                    else:
                        edge_data["capacity"] = edge.capacity
                        edge_data["current_status"] = new_status.value

    def register_incident(self, incident_id: str, incident_data: Dict[str, Any]):
        with self._lock:
            self._active_incidents[incident_id] = incident_data

    def get_incident(self, incident_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            return self._active_incidents.get(incident_id)

    def _build_active_nx_graph(self) -> nx.DiGraph:
        """Returns nx graph with unblocked edges only."""
        G_sub = nx.DiGraph()
        for n_id in self._nodes:
            G_sub.add_node(n_id)
        for e_id, e in self._edges.items():
            if e.current_status != RoadStatus.COMPLETELY_BLOCKED:
                weight = e.base_travel_time_minutes * (100.0 / max(1.0, e.capacity))
                G_sub.add_edge(e.source_node, e.target_node, key=e_id, weight=weight, distance_km=e.distance_km)
        return G_sub
