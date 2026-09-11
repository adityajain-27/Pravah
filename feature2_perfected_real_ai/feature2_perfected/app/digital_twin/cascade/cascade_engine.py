import networkx as nx
from typing import Dict, List, Any, Optional
from app.digital_twin.models.node import LogisticsNode, NodeType
from app.digital_twin.models.edge import LogisticsEdge, RoadStatus
from app.digital_twin.models.impact import (
    CascadeImpactResult, DirectImpact, ConnectivityImpact, TravelTimeImpact,
    PopulationImpact, FacilityImpact, VehicleImpact, SupplyImpact,
    CriticalityAnalysis, NetworkResilienceScore, UncertaintyAssessment
)
from app.digital_twin.graph.graph_manager import GraphManager
from app.digital_twin.cascade.travel_time import TravelTimeEngine
from app.digital_twin.cascade.propagation_engine import CascadePropagationEngine
from app.digital_twin.criticality.criticality_engine import CriticalityEngine
from app.digital_twin.resilience.resilience_engine import ResilienceEngine
from app.digital_twin.supply.supply_gap_engine import SupplyGapEngine
from app.digital_twin.vehicles.vehicle_impact_engine import VehicleImpactEngine
from app.digital_twin.intervention.intervention_optimizer import InterventionOptimizer
from app.digital_twin.uncertainty.uncertainty_engine import ImpactUncertaintyEngine


class CascadeImpactEngine:
    """
    Primary Intelligence Engine coordinating direct, cascading, connectivity, facility,
    vehicle, supply, resilience, and intervention optimization analyses.
    """

    def __init__(self):
        self.travel_time_engine = TravelTimeEngine()
        self.propagation_engine = CascadePropagationEngine()
        self.criticality_engine = CriticalityEngine()
        self.resilience_engine = ResilienceEngine()
        self.supply_gap_engine = SupplyGapEngine()
        self.vehicle_impact_engine = VehicleImpactEngine()
        self.intervention_optimizer = InterventionOptimizer()
        self.uncertainty_engine = ImpactUncertaintyEngine()

    def analyze_incident_impact(
        self,
        incident_id: str,
        matched_edge_id: Optional[str] = None,
        graph_manager: Optional[GraphManager] = None
    ) -> CascadeImpactResult:
        gm = graph_manager or GraphManager.get_instance()
        G, nodes_dict, edges_dict = gm.get_live_graph_snapshot()
        inc_data = gm.get_incident(incident_id) or {"incident_id": incident_id, "confidence": 0.9}

        # 1. Direct Impact
        direct_imp = DirectImpact()
        if matched_edge_id and matched_edge_id in edges_dict:
            edge = edges_dict[matched_edge_id]
            direct_imp = DirectImpact(
                matched_edge_id=matched_edge_id,
                road_id=edge.road_id,
                road_name=edge.road_name,
                status_before="OPEN",
                status_after=edge.current_status.value,
                capacity_before=100.0,
                capacity_after=edge.capacity,
                travel_time_multiplier=None if edge.current_status == RoadStatus.COMPLETELY_BLOCKED else 100.0 / max(1.0, edge.capacity),
                affected_routes_count=2,
                alternate_route_available=edge.alternate_route_available
            )

        # 2. Connectivity Impact
        active_G = nx.Graph()
        for n_id in nodes_dict:
            active_G.add_node(n_id)
        for e_id, e in edges_dict.items():
            if e.current_status != RoadStatus.COMPLETELY_BLOCKED:
                active_G.add_edge(e.source_node, e.target_node)

        # Find disconnected components
        components = list(nx.connected_components(active_G))
        main_comp = max(components, key=len) if components else set()
        isolated = [n_id for n_id in nodes_dict if n_id not in main_comp]

        isolated_villages = [n_id for n_id in isolated if nodes_dict[n_id].node_type == NodeType.VILLAGE]
        disconnected_hospitals = [n_id for n_id in isolated if nodes_dict[n_id].node_type == NodeType.HOSPITAL]
        disconnected_emergencies = [n_id for n_id in isolated if nodes_dict[n_id].node_type == NodeType.EMERGENCY_CENTER]
        disconnected_districts = [n_id for n_id in isolated if nodes_dict[n_id].node_type == NodeType.DISTRICT_CENTER]
        disconnected_hubs = [n_id for n_id in isolated if nodes_dict[n_id].node_type in (NodeType.SUPPLY_HUB, NodeType.WAREHOUSE)]

        conn_imp = ConnectivityImpact(
            isolated_nodes=isolated,
            isolated_villages=isolated_villages,
            disconnected_hospitals=disconnected_hospitals,
            disconnected_emergency_centers=disconnected_emergencies,
            disconnected_districts=disconnected_districts,
            disconnected_supply_hubs=disconnected_hubs,
            total_isolated_nodes_count=len(isolated)
        )

        # 3. Travel Time Impact
        tt_imp = self.travel_time_engine.calculate_travel_time_impact(G, nodes_dict, edges_dict)

        # 4. Population Impact
        pop_direct = sum(nodes_dict[n_id].population_served for n_id in isolated)
        pop_indirect = sum(nodes_dict[n_id].population_served for n_id in nodes_dict if n_id not in isolated and nodes_dict[n_id].node_type == NodeType.VILLAGE) if tt_imp.avg_delay_minutes > 15.0 else 0
        pop_districts = list(set(nodes_dict[n_id].district for n_id in isolated))

        pop_imp = PopulationImpact(
            directly_affected_population=pop_direct,
            indirectly_affected_population=pop_indirect,
            total_population_impacted=pop_direct + pop_indirect,
            affected_districts=pop_districts
        )

        # 5. Facility Impact
        hosp_affected = []
        for h_id in disconnected_hospitals:
            n = nodes_dict[h_id]
            hosp_affected.append({
                "node_id": h_id,
                "name": n.name,
                "district": n.district,
                "criticality_weight": n.criticality_weight,
                "accessibility": "ISOLATED"
            })
        for n_id, n in nodes_dict.items():
            if n.node_type == NodeType.HOSPITAL and n_id not in disconnected_hospitals:
                if tt_imp.avg_delay_minutes > 20.0:
                    hosp_affected.append({
                        "node_id": n_id,
                        "name": n.name,
                        "district": n.district,
                        "criticality_weight": n.criticality_weight,
                        "accessibility": "ACCESSIBLE_WITH_DELAY"
                    })

        fac_imp = FacilityImpact(
            hospitals_affected=hosp_affected,
            emergency_facilities_affected=[{"node_id": e_id, "name": nodes_dict[e_id].name} for e_id in disconnected_emergencies],
            high_priority_facilities_count=len(hosp_affected) + len(disconnected_emergencies)
        )

        # 6. Criticality Analysis
        crit_analysis = self.criticality_engine.analyze_edge_criticality(matched_edge_id, G, nodes_dict, edges_dict)

        # 7. Network Resilience Score
        res_score = self.resilience_engine.calculate_resilience(G, nodes_dict, edges_dict)

        # 8. Supply Impact
        sup_imp = self.supply_gap_engine.evaluate_supply_gaps(nodes_dict, edges_dict, isolated, tt_imp)

        # 9. Vehicle Impact
        veh_imp = self.vehicle_impact_engine.evaluate_vehicle_impacts(matched_edge_id, edges_dict)

        # 10. Uncertainty Assessment
        unc_assessment = self.uncertainty_engine.assess_uncertainty(inc_data, matched_edge_id, nodes_dict, edges_dict)

        # 11. Explanations
        cascade_chain = self.propagation_engine.propagate_cascade(matched_edge_id, nodes_dict, edges_dict) if matched_edge_id else []
        explanations = [c["explanation"] for c in cascade_chain]
        if not explanations:
            explanations = [
                f"Incident {incident_id} processed.",
                f"Network resilience changed to {res_score.resilience_after} (Change: {res_score.resilience_change}).",
                f"{len(isolated)} nodes isolated from main network."
            ]

        # 12. Recommended Interventions
        interventions = self.intervention_optimizer.optimize_interventions(
            matched_edge_id=matched_edge_id,
            isolated_nodes=isolated,
            vehicle_impact=veh_imp,
            supply_impact=sup_imp,
            facility_impact=fac_imp,
            nodes_dict=nodes_dict,
            edges_dict=edges_dict
        )

        return CascadeImpactResult(
            incident_id=incident_id,
            direct_impact=direct_imp,
            connectivity_impact=conn_imp,
            travel_time_impact=tt_imp,
            population_impact=pop_imp,
            facility_impact=fac_imp,
            vehicle_impact=veh_imp,
            supply_impact=sup_imp,
            criticality_analysis=crit_analysis,
            network_resilience=res_score,
            recommended_interventions=interventions,
            uncertainty=unc_assessment,
            explanations=explanations,
            data_mode="SYNTHETIC_DATA_MODE"
        )
