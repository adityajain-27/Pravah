from abc import ABC, abstractmethod
from typing import List, Dict, Any


class SupplyDataProvider(ABC):
    @abstractmethod
    def get_supply_inventories(self) -> List[Dict[str, Any]]:
        pass

    @abstractmethod
    def get_data_mode(self) -> str:
        pass


class SyntheticSupplyDataProvider(SupplyDataProvider):
    def __init__(self):
        self._inventories = [
            {
                "node_id": "NODE_GHY",
                "commodity": "ESSENTIAL_MEDICINES",
                "stock_level_days": 30.0,
                "daily_consumption_units": 500,
                "critical_threshold_days": 5.0
            },
            {
                "node_id": "NODE_SHL",
                "commodity": "MEDICAL_OXYGEN",
                "stock_level_days": 12.0,
                "daily_consumption_units": 100,
                "critical_threshold_days": 3.0
            },
            {
                "node_id": "NODE_IMP",
                "commodity": "SURGICAL_SUPPLIES",
                "stock_level_days": 4.0,
                "daily_consumption_units": 80,
                "critical_threshold_days": 2.0
            },
            {
                "node_id": "NODE_UKH",
                "commodity": "GRAIN_RATIONS",
                "stock_level_days": 3.0,
                "daily_consumption_units": 200,
                "critical_threshold_days": 2.0
            },
            {
                "node_id": "NODE_AIZ",
                "commodity": "DIESEL_FUEL",
                "stock_level_days": 5.0,
                "daily_consumption_units": 1500,
                "critical_threshold_days": 3.0
            }
        ]

    def get_supply_inventories(self) -> List[Dict[str, Any]]:
        return self._inventories

    def get_data_mode(self) -> str:
        return "SYNTHETIC_DATA_MODE"
