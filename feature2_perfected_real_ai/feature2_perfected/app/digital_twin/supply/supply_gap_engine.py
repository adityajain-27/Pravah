from typing import Dict, List, Any
from app.digital_twin.models.node import LogisticsNode, NodeType
from app.digital_twin.models.edge import LogisticsEdge
from app.digital_twin.models.impact import SupplyImpact, TravelTimeImpact
from app.digital_twin.providers.supply_provider import SyntheticSupplyDataProvider


class SupplyGapEngine:
    """
    Evaluates supply gaps, commodity depletion timelines, and logistics flow risks.
    """

    def __init__(self, provider: SyntheticSupplyDataProvider = None):
        self.provider = provider or SyntheticSupplyDataProvider()

    def evaluate_supply_gaps(
        self,
        nodes_dict: Dict[str, LogisticsNode],
        edges_dict: Dict[str, LogisticsEdge],
        isolated_nodes: List[str],
        travel_time_impact: TravelTimeImpact
    ) -> SupplyImpact:
        inventories = self.provider.get_supply_inventories()
        disrupted_commodities = set()
        gap_details = []
        max_priority_level = 0
        priority_map = {0: "NORMAL", 1: "HIGH", 2: "CRITICAL", 3: "EMERGENCY"}

        for item in inventories:
            n_id = item["node_id"]
            commodity = item["commodity"]
            stock_days = item["stock_level_days"]
            crit_threshold = item["critical_threshold_days"]
            node = nodes_dict.get(n_id)

            if not node:
                continue

            is_isolated = n_id in isolated_nodes
            has_delay = travel_time_impact.avg_delay_minutes > 15.0

            if is_isolated:
                disrupted_commodities.add(commodity)
                gap_prob = 0.95
                estimated_depletion_hours = round(stock_days * 24.0, 1)
                item_priority = "EMERGENCY" if stock_days <= crit_threshold else "CRITICAL"
                max_priority_level = max(max_priority_level, 3 if item_priority == "EMERGENCY" else 2)

                gap_details.append({
                    "node_id": n_id,
                    "node_name": node.name,
                    "district": node.district,
                    "commodity": commodity,
                    "supply_status": "DISRUPTED_ISOLATED",
                    "stock_level_days": stock_days,
                    "estimated_depletion_hours": estimated_depletion_hours,
                    "supply_gap_probability": gap_prob,
                    "priority": item_priority,
                    "action_required": f"Immediate air drop / off-road supply of {commodity} needed."
                })
            elif has_delay:
                disrupted_commodities.add(commodity)
                gap_prob = 0.45
                estimated_depletion_hours = round((stock_days + 1.5) * 24.0, 1)
                item_priority = "HIGH"
                max_priority_level = max(max_priority_level, 1)

                gap_details.append({
                    "node_id": n_id,
                    "node_name": node.name,
                    "district": node.district,
                    "commodity": commodity,
                    "supply_status": "DELAYED_PASSABLE",
                    "stock_level_days": stock_days,
                    "estimated_depletion_hours": estimated_depletion_hours,
                    "supply_gap_probability": gap_prob,
                    "priority": item_priority,
                    "action_required": f"Pre-position buffer stock for {commodity} to mitigate transport delays."
                })

        overall_prob = 0.90 if isolated_nodes else (0.40 if travel_time_impact.avg_delay_minutes > 15.0 else 0.10)

        return SupplyImpact(
            supply_gap_probability=overall_prob,
            disrupted_commodities=list(disrupted_commodities),
            supply_gap_details=gap_details,
            overall_priority=priority_map.get(max_priority_level, "NORMAL")
        )
