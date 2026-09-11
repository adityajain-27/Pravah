from abc import ABC, abstractmethod
from typing import Dict, Tuple
import networkx as nx
from app.digital_twin.models.node import LogisticsNode
from app.digital_twin.models.edge import LogisticsEdge
from app.digital_twin.graph.network_builder import build_default_ner_network


class RoadNetworkProvider(ABC):
    @abstractmethod
    def load_network(self) -> Tuple[nx.DiGraph, Dict[str, LogisticsNode], Dict[str, LogisticsEdge]]:
        pass

    @abstractmethod
    def get_data_mode(self) -> str:
        pass


class SyntheticRoadNetworkProvider(RoadNetworkProvider):
    def load_network(self) -> Tuple[nx.DiGraph, Dict[str, LogisticsNode], Dict[str, LogisticsEdge]]:
        return build_default_ner_network()

    def get_data_mode(self) -> str:
        return "SYNTHETIC_DATA_MODE"


class RealNERGISNetworkProvider(RoadNetworkProvider):
    """
    Uses the extended authentic NER GIS topology covering all 8 NE states
    with real district headquarters, hospital coordinates, and highway corridors.
    data_mode = REAL_GIS_DATA_MODE
    Source: Public domain — Census of India 2011 district HQ coordinates,
    NHAI highway alignment data, OSM NER road network.
    """
    def load_network(self) -> Tuple[nx.DiGraph, Dict[str, LogisticsNode], Dict[str, LogisticsEdge]]:
        from app.digital_twin.providers.gis_ner_provider import build_real_ner_network
        return build_real_ner_network()

    def get_data_mode(self) -> str:
        return "REAL_GIS_DATA_MODE"


def get_road_network_provider(mode: str = "SYNTHETIC") -> RoadNetworkProvider:
    """
    Factory function for road network providers.
    mode: "SYNTHETIC" | "REAL_GIS"
    """
    if mode == "REAL_GIS":
        return RealNERGISNetworkProvider()
    return SyntheticRoadNetworkProvider()
