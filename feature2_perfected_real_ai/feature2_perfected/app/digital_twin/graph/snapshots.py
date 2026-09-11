import copy
import networkx as nx
from typing import Tuple, Dict
from app.digital_twin.models.node import LogisticsNode
from app.digital_twin.models.edge import LogisticsEdge


def create_graph_snapshot(
    G: nx.DiGraph,
    nodes_dict: Dict[str, LogisticsNode],
    edges_dict: Dict[str, LogisticsEdge]
) -> Tuple:
    """
    Creates an isolated deep-copy snapshot of the network graph and dicts.
    Guarantees that simulation modifications leave the original graph unchanged.
    """
    snapshot_G = copy.deepcopy(G)
    snapshot_nodes = copy.deepcopy(nodes_dict)
    snapshot_edges = copy.deepcopy(edges_dict)
    return snapshot_G, snapshot_nodes, snapshot_edges
