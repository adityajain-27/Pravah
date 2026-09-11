from abc import ABC, abstractmethod
from typing import List, Dict, Any, Optional


class VehicleDataProvider(ABC):
    @abstractmethod
    def get_active_vehicles(self) -> List[Dict[str, Any]]:
        pass

    @abstractmethod
    def get_vehicle_by_id(self, vehicle_id: str) -> Optional[Dict[str, Any]]:
        pass

    @abstractmethod
    def get_data_mode(self) -> str:
        pass


class SyntheticVehicleDataProvider(VehicleDataProvider):
    def __init__(self):
        self._vehicles = [
            {
                "vehicle_id": "TRK-101",
                "vehicle_type": "MEDICINE_TRANSPORT",
                "latitude": 25.0,
                "longitude": 94.2,
                "current_road_id": "NH-702",
                "current_edge_id": "EDGE_NODE_IMP_NODE_UKH",
                "destination": "NODE_UKH",
                "cargo": "ESSENTIAL_MEDICINES_OXYGEN",
                "cargo_priority": "EMERGENCY",
                "status": "EN_ROUTE"
            },
            {
                "vehicle_id": "TRK-102",
                "vehicle_type": "FOOD_SUPPLY_TRUCK",
                "latitude": 25.8,
                "longitude": 93.9,
                "current_road_id": "NH-39",
                "current_edge_id": "EDGE_NODE_DPR_NODE_KHM",
                "destination": "NODE_KHM",
                "cargo": "RICE_GRAIN_RATIONS",
                "cargo_priority": "HIGH",
                "status": "EN_ROUTE"
            },
            {
                "vehicle_id": "TRK-103",
                "vehicle_type": "FUEL_TANKER",
                "latitude": 24.8,
                "longitude": 92.8,
                "current_road_id": "NH-54",
                "current_edge_id": "EDGE_NODE_SIL_NODE_AIZ",
                "destination": "NODE_AIZ",
                "cargo": "DIESEL_PETROL",
                "cargo_priority": "CRITICAL",
                "status": "EN_ROUTE"
            }
        ]

    def get_active_vehicles(self) -> List[Dict[str, Any]]:
        return self._vehicles

    def get_vehicle_by_id(self, vehicle_id: str) -> Optional[Dict[str, Any]]:
        for v in self._vehicles:
            if v["vehicle_id"] == vehicle_id:
                return v
        return None

    def get_data_mode(self) -> str:
        return "SYNTHETIC_DATA_MODE"
