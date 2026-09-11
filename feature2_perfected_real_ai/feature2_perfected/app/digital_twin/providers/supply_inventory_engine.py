"""
Dynamic Supply Inventory & Depletion Engine (Priority 4).

Tracks real-time stock levels for essential commodities at each NER supply node,
applies continuous consumption rates, and provides:
- Depletion countdown (hours until stockout) per commodity per node
- Resupply schedule and last resupply timestamp
- Priority escalation (NORMAL → HIGH → CRITICAL → EMERGENCY) as stocks drop
- Event-driven consumption spikes (e.g., disaster, population surge)

Commodity types tracked:
  FOOD_GRAIN, MEDICINES, FUEL, POTABLE_WATER, LPG_CYLINDERS, EMERGENCY_KITS
"""

import math
import threading
from datetime import datetime, timezone
from typing import Dict, List, Optional


# ── COMMODITY DEFINITIONS ────────────────────────────────────────────────────
COMMODITIES = ["FOOD_GRAIN", "MEDICINES", "FUEL", "POTABLE_WATER", "LPG_CYLINDERS", "EMERGENCY_KITS"]

# Consumption rates in % of total capacity per day (under normal conditions)
BASE_CONSUMPTION_RATE_PER_DAY = {
    "FOOD_GRAIN": 5.0,
    "MEDICINES": 3.5,
    "FUEL": 6.0,
    "POTABLE_WATER": 7.0,
    "LPG_CYLINDERS": 4.0,
    "EMERGENCY_KITS": 0.5,
}

# Consumption spike multiplier during a declared emergency
EMERGENCY_SPIKE_MULTIPLIER = {
    "FOOD_GRAIN": 2.0,
    "MEDICINES": 4.0,
    "FUEL": 3.0,
    "POTABLE_WATER": 3.5,
    "LPG_CYLINDERS": 2.5,
    "EMERGENCY_KITS": 8.0,
}

# Minimum safe stock level (below this → CRITICAL)
MIN_SAFE_STOCK_PCT = 15.0

# Initial stock levels per node (% of capacity)
INITIAL_STOCK_PCT: Dict[str, Dict[str, float]] = {
    # Major hubs start well-stocked
    "NODE_GHY": {"FOOD_GRAIN": 90.0, "MEDICINES": 85.0, "FUEL": 88.0, "POTABLE_WATER": 80.0, "LPG_CYLINDERS": 82.0, "EMERGENCY_KITS": 95.0},
    "NODE_SIL": {"FOOD_GRAIN": 75.0, "MEDICINES": 70.0, "FUEL": 72.0, "POTABLE_WATER": 68.0, "LPG_CYLINDERS": 70.0, "EMERGENCY_KITS": 78.0},
    "NODE_JOR": {"FOOD_GRAIN": 68.0, "MEDICINES": 65.0, "FUEL": 60.0, "POTABLE_WATER": 62.0, "LPG_CYLINDERS": 64.0, "EMERGENCY_KITS": 70.0},
    "NODE_TEZ": {"FOOD_GRAIN": 72.0, "MEDICINES": 65.0, "FUEL": 68.0, "POTABLE_WATER": 60.0, "LPG_CYLINDERS": 65.0, "EMERGENCY_KITS": 72.0},
    "NODE_DBC": {"FOOD_GRAIN": 65.0, "MEDICINES": 60.0, "FUEL": 62.0, "POTABLE_WATER": 58.0, "LPG_CYLINDERS": 60.0, "EMERGENCY_KITS": 68.0},
    "NODE_LUM": {"FOOD_GRAIN": 70.0, "MEDICINES": 55.0, "FUEL": 65.0, "POTABLE_WATER": 55.0, "LPG_CYLINDERS": 58.0, "EMERGENCY_KITS": 65.0},
    # Hospitals/emergency centers need high medicine stock
    "NODE_SHL": {"FOOD_GRAIN": 55.0, "MEDICINES": 80.0, "FUEL": 50.0, "POTABLE_WATER": 60.0, "LPG_CYLINDERS": 55.0, "EMERGENCY_KITS": 85.0},
    "NODE_KHM": {"FOOD_GRAIN": 50.0, "MEDICINES": 72.0, "FUEL": 48.0, "POTABLE_WATER": 55.0, "LPG_CYLINDERS": 50.0, "EMERGENCY_KITS": 78.0},
    "NODE_IMP": {"FOOD_GRAIN": 48.0, "MEDICINES": 68.0, "FUEL": 45.0, "POTABLE_WATER": 50.0, "LPG_CYLINDERS": 48.0, "EMERGENCY_KITS": 75.0},
    "NODE_AIZ": {"FOOD_GRAIN": 45.0, "MEDICINES": 60.0, "FUEL": 42.0, "POTABLE_WATER": 48.0, "LPG_CYLINDERS": 45.0, "EMERGENCY_KITS": 70.0},
    "NODE_GTK": {"FOOD_GRAIN": 55.0, "MEDICINES": 65.0, "FUEL": 50.0, "POTABLE_WATER": 55.0, "LPG_CYLINDERS": 52.0, "EMERGENCY_KITS": 72.0},
    "NODE_ITA": {"FOOD_GRAIN": 52.0, "MEDICINES": 58.0, "FUEL": 55.0, "POTABLE_WATER": 50.0, "LPG_CYLINDERS": 50.0, "EMERGENCY_KITS": 68.0},
    # Remote / high-altitude nodes start lower
    "NODE_UKH": {"FOOD_GRAIN": 35.0, "MEDICINES": 30.0, "FUEL": 28.0, "POTABLE_WATER": 40.0, "LPG_CYLINDERS": 30.0, "EMERGENCY_KITS": 45.0},
    "NODE_CHP": {"FOOD_GRAIN": 38.0, "MEDICINES": 32.0, "FUEL": 30.0, "POTABLE_WATER": 42.0, "LPG_CYLINDERS": 32.0, "EMERGENCY_KITS": 48.0},
    "NODE_TWG": {"FOOD_GRAIN": 30.0, "MEDICINES": 28.0, "FUEL": 22.0, "POTABLE_WATER": 35.0, "LPG_CYLINDERS": 25.0, "EMERGENCY_KITS": 40.0},
    "NODE_YNG": {"FOOD_GRAIN": 28.0, "MEDICINES": 25.0, "FUEL": 20.0, "POTABLE_WATER": 30.0, "LPG_CYLINDERS": 22.0, "EMERGENCY_KITS": 38.0},
    "NODE_MON": {"FOOD_GRAIN": 32.0, "MEDICINES": 28.0, "FUEL": 25.0, "POTABLE_WATER": 38.0, "LPG_CYLINDERS": 28.0, "EMERGENCY_KITS": 42.0},
    "NODE_MNG": {"FOOD_GRAIN": 25.0, "MEDICINES": 22.0, "FUEL": 18.0, "POTABLE_WATER": 30.0, "LPG_CYLINDERS": 20.0, "EMERGENCY_KITS": 35.0},
    "NODE_LGL": {"FOOD_GRAIN": 30.0, "MEDICINES": 26.0, "FUEL": 22.0, "POTABLE_WATER": 35.0, "LPG_CYLINDERS": 24.0, "EMERGENCY_KITS": 40.0},
    "NODE_AGT": {"FOOD_GRAIN": 62.0, "MEDICINES": 55.0, "FUEL": 60.0, "POTABLE_WATER": 58.0, "LPG_CYLINDERS": 58.0, "EMERGENCY_KITS": 65.0},
    "NODE_TUR": {"FOOD_GRAIN": 45.0, "MEDICINES": 40.0, "FUEL": 42.0, "POTABLE_WATER": 45.0, "LPG_CYLINDERS": 40.0, "EMERGENCY_KITS": 55.0},
    "NODE_DPR": {"FOOD_GRAIN": 68.0, "MEDICINES": 60.0, "FUEL": 65.0, "POTABLE_WATER": 62.0, "LPG_CYLINDERS": 62.0, "EMERGENCY_KITS": 70.0},
}


def _priority_from_stock(stock_pct: float) -> str:
    if stock_pct <= 0.0:
        return "EMERGENCY"
    elif stock_pct < MIN_SAFE_STOCK_PCT:
        return "CRITICAL"
    elif stock_pct < 30.0:
        return "HIGH"
    elif stock_pct < 50.0:
        return "NORMAL"
    else:
        return "ADEQUATE"


def _depletion_hours(stock_pct: float, consumption_pct_per_day: float) -> Optional[float]:
    """How many hours until stockout given current stock and consumption rate."""
    if consumption_pct_per_day <= 0:
        return None
    if stock_pct <= 0:
        return 0.0
    return round((stock_pct / consumption_pct_per_day) * 24.0, 1)


class CommodityStock:
    """Tracks one commodity at one node."""

    def __init__(self, node_id: str, commodity: str, initial_pct: float):
        self.node_id = node_id
        self.commodity = commodity
        self.stock_pct = max(0.0, min(100.0, initial_pct))
        self.base_rate = BASE_CONSUMPTION_RATE_PER_DAY[commodity]
        self.emergency_active = False
        self.last_resupply: Optional[str] = None
        self.resupply_quantity_pct: float = 0.0
        self.alerts: List[str] = []
        self.history: List[Dict] = [{
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "stock_pct": round(initial_pct, 2),
            "event": "INITIALIZED"
        }]

    @property
    def effective_rate_per_day(self) -> float:
        if self.emergency_active:
            return self.base_rate * EMERGENCY_SPIKE_MULTIPLIER[self.commodity]
        return self.base_rate

    @property
    def priority(self) -> str:
        return _priority_from_stock(self.stock_pct)

    @property
    def depletion_hours(self) -> Optional[float]:
        return _depletion_hours(self.stock_pct, self.effective_rate_per_day)

    def consume(self, delta_hours: float):
        rate_per_hour = self.effective_rate_per_day / 24.0
        consumed = rate_per_hour * delta_hours
        self.stock_pct = max(0.0, self.stock_pct - consumed)
        p = self.priority
        if p in ("CRITICAL", "EMERGENCY") and p not in [a.split(":")[0] for a in self.alerts[-3:]]:
            self.alerts.append(f"{p}: {self.commodity} at {round(self.stock_pct, 1)}% — node {self.node_id}")
        self.history.append({
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "stock_pct": round(self.stock_pct, 2),
            "event": "CONSUMED"
        })

    def resupply(self, quantity_pct: float):
        prev = self.stock_pct
        self.stock_pct = min(100.0, self.stock_pct + quantity_pct)
        self.last_resupply = datetime.now(timezone.utc).isoformat()
        self.resupply_quantity_pct = quantity_pct
        self.alerts.append(f"RESUPPLY: +{round(quantity_pct, 1)}% {self.commodity} at {self.node_id}")
        self.history.append({
            "timestamp": self.last_resupply,
            "stock_pct": round(self.stock_pct, 2),
            "event": f"RESUPPLY +{round(quantity_pct, 1)}%"
        })

    def to_dict(self) -> Dict:
        return {
            "node_id": self.node_id,
            "commodity": self.commodity,
            "stock_pct": round(self.stock_pct, 2),
            "priority": self.priority,
            "depletion_hours": self.depletion_hours,
            "effective_consumption_rate_per_day": round(self.effective_rate_per_day, 3),
            "emergency_spike_active": self.emergency_active,
            "last_resupply": self.last_resupply,
            "alerts": self.alerts[-3:],
        }


class SupplyInventoryEngine:
    """
    Global supply inventory tracker for all NER nodes and all commodities.
    Thread-safe. Advances depletion over real-time ticks.
    """

    def __init__(self):
        self._stocks: Dict[str, Dict[str, CommodityStock]] = {}
        self._lock = threading.Lock()
        self._running = False
        self._tick_interval = 30.0          # every 30 real seconds
        self._sim_hours_per_tick = 1.0      # simulate 1 hour per tick → 48x compressed day

    def initialize(self, node_ids: List[str]):
        with self._lock:
            self._stocks = {}
            for node_id in node_ids:
                self._stocks[node_id] = {}
                init_map = INITIAL_STOCK_PCT.get(node_id, {})
                for commodity in COMMODITIES:
                    init_pct = init_map.get(commodity, 50.0)
                    self._stocks[node_id][commodity] = CommodityStock(node_id, commodity, init_pct)

    def tick(self):
        """Advance all stocks by _sim_hours_per_tick hours of consumption."""
        with self._lock:
            for node_stocks in self._stocks.values():
                for stock in node_stocks.values():
                    stock.consume(self._sim_hours_per_tick)

    def activate_emergency_spike(self, node_id: str, commodities: Optional[List[str]] = None):
        """Activate emergency consumption rates for specified commodities at a node."""
        with self._lock:
            if node_id in self._stocks:
                targets = commodities or COMMODITIES
                for c in targets:
                    if c in self._stocks[node_id]:
                        self._stocks[node_id][c].emergency_active = True

    def deactivate_emergency_spike(self, node_id: str, commodities: Optional[List[str]] = None):
        with self._lock:
            if node_id in self._stocks:
                targets = commodities or COMMODITIES
                for c in targets:
                    if c in self._stocks[node_id]:
                        self._stocks[node_id][c].emergency_active = False

    def apply_resupply(self, node_id: str, commodity: str, quantity_pct: float):
        with self._lock:
            if node_id in self._stocks and commodity in self._stocks[node_id]:
                self._stocks[node_id][commodity].resupply(quantity_pct)

    def get_node_stocks(self, node_id: str) -> Optional[Dict]:
        with self._lock:
            if node_id not in self._stocks:
                return None
            node_data = {}
            for commodity, stock in self._stocks[node_id].items():
                node_data[commodity] = stock.to_dict()
            return node_data

    def get_critical_alerts(self) -> List[Dict]:
        """Return all nodes with CRITICAL or EMERGENCY status commodities."""
        alerts = []
        with self._lock:
            for node_id, stocks in self._stocks.items():
                for c, stock in stocks.items():
                    if stock.priority in ("CRITICAL", "EMERGENCY"):
                        alerts.append({
                            "node_id": node_id,
                            "commodity": c,
                            "stock_pct": round(stock.stock_pct, 2),
                            "priority": stock.priority,
                            "depletion_hours": stock.depletion_hours,
                            "emergency_spike_active": stock.emergency_active,
                        })
        return sorted(alerts, key=lambda x: x["stock_pct"])

    def get_network_supply_summary(self) -> Dict:
        """High-level supply health across the whole NER network."""
        total_stocks = []
        critical_nodes = set()
        emergency_nodes = set()
        with self._lock:
            for node_id, stocks in self._stocks.items():
                for c, stock in stocks.items():
                    total_stocks.append(stock.stock_pct)
                    if stock.priority == "CRITICAL":
                        critical_nodes.add(node_id)
                    elif stock.priority == "EMERGENCY":
                        emergency_nodes.add(node_id)
        avg = sum(total_stocks) / len(total_stocks) if total_stocks else 0.0
        return {
            "average_stock_pct": round(avg, 2),
            "critical_nodes_count": len(critical_nodes),
            "emergency_nodes_count": len(emergency_nodes),
            "critical_nodes": list(critical_nodes),
            "emergency_nodes": list(emergency_nodes),
            "overall_priority": "EMERGENCY" if emergency_nodes else ("CRITICAL" if critical_nodes else ("HIGH" if avg < 40 else "NORMAL")),
            "timestamp": datetime.now(timezone.utc).isoformat()
        }

    def get_all_stocks(self) -> Dict:
        with self._lock:
            result = {}
            for node_id, stocks in self._stocks.items():
                result[node_id] = {c: s.to_dict() for c, s in stocks.items()}
            return result
