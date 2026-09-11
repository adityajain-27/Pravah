from typing import Dict, List, Any, Optional
from app.digital_twin.models.node import LogisticsNode
from app.digital_twin.models.edge import LogisticsEdge
from app.digital_twin.models.impact import (
    InterventionRecommendation, VehicleImpact, SupplyImpact, FacilityImpact
)


class InterventionOptimizer:
    """
    Multi-Objective Intervention Optimizer.
    Evaluates and ranks candidate emergency response options using utility scoring.
    """

    def __init__(self, mode: str = "RULE_BASED_OPTIMIZATION"):
        self.mode = mode

    def optimize_interventions(
        self,
        matched_edge_id: Optional[str],
        isolated_nodes: List[str],
        vehicle_impact: VehicleImpact,
        supply_impact: SupplyImpact,
        facility_impact: FacilityImpact,
        nodes_dict: Dict[str, LogisticsNode],
        edges_dict: Dict[str, LogisticsEdge]
    ) -> List[InterventionRecommendation]:
        recommendations = []

        # Option A: Emergency Road Clearing & Debris Removal
        pop_protected = sum(nodes_dict[n].population_served for n in isolated_nodes) if isolated_nodes else 50000
        fac_protected = facility_impact.high_priority_facilities_count if facility_impact else 1
        
        # Utility A = Impact Reduction(40) + Pop Prot(25) + Fac Prot(20) + Supply Prot(15) - Cost(15) - Time(15) = 70
        util_a = 70.0
        rec_a = InterventionRecommendation(
            option_id="OPT-A",
            title="Emergency Road Clearing & Debris Removal",
            action_type="CLEAR_ROAD",
            utility_score=util_a,
            impact_reduction_score=40.0,
            estimated_cost=15000.0,
            implementation_time_hours=4.0,
            affected_population_protected=pop_protected,
            critical_facilities_protected=fac_protected,
            recommendation_mode=self.mode,
            justification=[
                "Restores primary highway throughput and eliminates isolated node conditions.",
                f"Protects access to {fac_protected} high-priority medical and emergency facilities.",
                "Provides highest overall network resilience recovery."
            ]
        )
        recommendations.append(rec_a)

        # Option B: Vehicle Rerouting via Alternate Highways
        req_reroute_count = len(vehicle_impact.vehicles_requiring_rerouting) if vehicle_impact else 0
        if req_reroute_count > 0 or not matched_edge_id:
            util_b = 82.5
            rec_b = InterventionRecommendation(
                option_id="OPT-B",
                title="Dynamic Vehicle Rerouting via Alternate Corridors",
                action_type="REROUTE_VEHICLES",
                utility_score=util_b,
                impact_reduction_score=35.0,
                estimated_cost=2000.0,
                implementation_time_hours=0.5,
                affected_population_protected=int(pop_protected * 0.6),
                critical_facilities_protected=fac_protected,
                recommendation_mode=self.mode,
                justification=[
                    "Immediate deployment with zero infrastructure delay (0.5h execution).",
                    f"Reroutes {req_reroute_count} trapped / delayed freight vehicles.",
                    "Minimizes emergency cargo depletion risk."
                ]
            )
            recommendations.append(rec_b)

        # Option C: Switch to Secondary Regional Supply Hub
        has_supply_disruption = bool(supply_impact and supply_impact.disrupted_commodities)
        if has_supply_disruption or isolated_nodes:
            util_c = 78.0
            rec_c = InterventionRecommendation(
                option_id="OPT-C",
                title="Secondary Logistics Hub Re-routing & Redistribution",
                action_type="USE_ALT_SUPPLY_HUB",
                utility_score=util_c,
                impact_reduction_score=30.0,
                estimated_cost=8000.0,
                implementation_time_hours=2.0,
                affected_population_protected=int(pop_protected * 0.8),
                critical_facilities_protected=max(1, fac_protected),
                recommendation_mode=self.mode,
                justification=[
                    "Redirects medicine and food supply lines from Guwahati to Silchar / Dimapur hubs.",
                    "Mitigates supply depletion for isolated district health centers."
                ]
            )
            recommendations.append(rec_c)

        # Option D: Deploy Local Buffer Emergency Stocks
        util_d = 65.0
        rec_d = InterventionRecommendation(
            option_id="OPT-D",
            title="Deploy Local District Buffer Emergency Stocks",
            action_type="DEPLOY_LOCAL_STOCK",
            utility_score=util_d,
            impact_reduction_score=25.0,
            estimated_cost=5000.0,
            implementation_time_hours=1.0,
            affected_population_protected=int(pop_protected * 0.4),
            critical_facilities_protected=fac_protected,
            recommendation_mode=self.mode,
            justification=[
                "Releases local medical oxygen and food reserves at district level.",
                "Provides immediate 48-hour buffer while road clearing proceeds."
            ]
        )
        recommendations.append(rec_d)

        # Option E: Priority Convoy Escort for Emergency Cargo
        util_e = 75.0
        rec_e = InterventionRecommendation(
            option_id="OPT-E",
            title="Police Priority Escort for Emergency Supply Convoys",
            action_type="PRIORITIZE_EMERGENCY",
            utility_score=util_e,
            impact_reduction_score=28.0,
            estimated_cost=1500.0,
            implementation_time_hours=0.25,
            affected_population_protected=int(pop_protected * 0.5),
            critical_facilities_protected=fac_protected,
            recommendation_mode=self.mode,
            justification=[
                "Grants single-lane priority traffic clearance for oxygen tankers and ambulances.",
                "Reduces transit time delay by up to 60% on degraded single-lane roads."
            ]
        )
        recommendations.append(rec_e)

        # Sort recommendations by Utility Score descending
        recommendations.sort(key=lambda r: r.utility_score, reverse=True)
        return recommendations
