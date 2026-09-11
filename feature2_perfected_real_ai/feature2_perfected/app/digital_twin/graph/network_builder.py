import networkx as nx
from typing import Dict, Tuple
from app.digital_twin.models.node import LogisticsNode, NodeType
from app.digital_twin.models.edge import LogisticsEdge, RoadStatus


def build_default_ner_network() -> Tuple[nx.DiGraph, Dict[str, LogisticsNode], Dict[str, LogisticsEdge]]:
    """
    Builds the baseline synthetic NER Logistics Network graph.
    Returns:
        (graph, nodes_dict, edges_dict)
    """
    G = nx.DiGraph()

    nodes_list = [
        LogisticsNode(
            node_id="NODE_GHY",
            node_type=NodeType.SUPPLY_HUB,
            name="Guwahati Central Supply Hub",
            latitude=26.1445,
            longitude=91.7362,
            district="Kamrup Metropolitan",
            state="Assam",
            population_served=1200000,
            criticality_weight=10.0,
            facility_type="REGIONAL_DISTRIBUTION_CENTER",
            supply_capacity=100.0,
            demand_level=20.0,
            emergency_priority=1
        ),
        LogisticsNode(
            node_id="NODE_SHL",
            node_type=NodeType.EMERGENCY_CENTER,
            name="Shillong Civil Hospital & Emergency Hub",
            latitude=25.5788,
            longitude=91.8933,
            district="East Khasi Hills",
            state="Meghalaya",
            population_served=350000,
            criticality_weight=9.0,
            facility_type="REFERRAL_HOSPITAL",
            supply_capacity=80.0,
            demand_level=75.0,
            emergency_priority=1
        ),
        LogisticsNode(
            node_id="NODE_SIL",
            node_type=NodeType.WAREHOUSE,
            name="Silchar Barak Valley Logistics Hub",
            latitude=24.8333,
            longitude=92.7789,
            district="Cachar",
            state="Assam",
            population_served=230000,
            criticality_weight=8.0,
            facility_type="DISTRICT_WAREHOUSE",
            supply_capacity=90.0,
            demand_level=60.0,
            emergency_priority=2
        ),
        LogisticsNode(
            node_id="NODE_LUM",
            node_type=NodeType.DISTRICT_CENTER,
            name="Lumding Railway & Transit Hub",
            latitude=25.7523,
            longitude=93.1706,
            district="Hojai",
            state="Assam",
            population_served=110000,
            criticality_weight=7.0,
            facility_type="TRANSIT_JUNCTION",
            supply_capacity=85.0,
            demand_level=50.0,
            emergency_priority=3
        ),
        LogisticsNode(
            node_id="NODE_DPR",
            node_type=NodeType.TRANSPORT_DEPOT,
            name="Dimapur Cargo Freight Depot",
            latitude=25.9060,
            longitude=93.7272,
            district="Dimapur",
            state="Nagaland",
            population_served=200000,
            criticality_weight=7.5,
            facility_type="FREIGHT_TERMINAL",
            supply_capacity=85.0,
            demand_level=65.0,
            emergency_priority=2
        ),
        LogisticsNode(
            node_id="NODE_KHM",
            node_type=NodeType.DISTRICT_CENTER,
            name="Kohima Administrative & Medical Center",
            latitude=25.6751,
            longitude=94.1086,
            district="Kohima",
            state="Nagaland",
            population_served=150000,
            criticality_weight=8.5,
            facility_type="DISTRICT_HOSPITAL",
            supply_capacity=70.0,
            demand_level=80.0,
            emergency_priority=1
        ),
        LogisticsNode(
            node_id="NODE_IMP",
            node_type=NodeType.HOSPITAL,
            name="RIMS Hospital Imphal",
            latitude=24.8170,
            longitude=93.9368,
            district="Imphal West",
            state="Manipur",
            population_served=450000,
            criticality_weight=9.5,
            facility_type="TERTIARY_HOSPITAL",
            supply_capacity=60.0,
            demand_level=90.0,
            emergency_priority=1
        ),
        LogisticsNode(
            node_id="NODE_UKH",
            node_type=NodeType.VILLAGE,
            name="Ukhrul High Altitude Settlement",
            latitude=25.1167,
            longitude=94.3667,
            district="Ukhrul",
            state="Manipur",
            population_served=45000,
            criticality_weight=6.5,
            facility_type="REMOTE_VILLAGE",
            supply_capacity=30.0,
            demand_level=70.0,
            emergency_priority=2
        ),
        LogisticsNode(
            node_id="NODE_CHP",
            node_type=NodeType.VILLAGE,
            name="Churachandpur Border Settlement",
            latitude=24.3333,
            longitude=93.6833,
            district="Churachandpur",
            state="Manipur",
            population_served=60000,
            criticality_weight=6.0,
            facility_type="VILLAGE_CLUSTER",
            supply_capacity=40.0,
            demand_level=65.0,
            emergency_priority=2
        ),
        LogisticsNode(
            node_id="NODE_AIZ",
            node_type=NodeType.VILLAGE,
            name="Aizawl Hill Village Cluster",
            latitude=23.7271,
            longitude=92.7176,
            district="Aizawl",
            state="Mizoram",
            population_served=290000,
            criticality_weight=8.0,
            facility_type="HILL_CAPITAL_HUB",
            supply_capacity=50.0,
            demand_level=85.0,
            emergency_priority=1
        ),
        LogisticsNode(
            node_id="NODE_AGT",
            node_type=NodeType.MARKET,
            name="Agartala Border Trade & Supply Hub",
            latitude=23.8315,
            longitude=91.2868,
            district="West Tripura",
            state="Tripura",
            population_served=500000,
            criticality_weight=8.0,
            facility_type="BORDER_COMMERCIAL_HUB",
            supply_capacity=80.0,
            demand_level=70.0,
            emergency_priority=2
        ),
        LogisticsNode(
            node_id="NODE_ITA",
            node_type=NodeType.TRANSPORT_DEPOT,
            name="Itanagar Capital Transport Depot",
            latitude=27.0844,
            longitude=93.6053,
            district="Papum Pare",
            state="Arunachal Pradesh",
            population_served=120000,
            criticality_weight=7.5,
            facility_type="CAPITAL_DEPOT",
            supply_capacity=65.0,
            demand_level=75.0,
            emergency_priority=1
        ),
        LogisticsNode(
            node_id="NODE_TEZ",
            node_type=NodeType.DISTRICT_CENTER,
            name="Tezpur Brahmaputra Crossing Hub",
            latitude=26.6338,
            longitude=92.8000,
            district="Sonitpur",
            state="Assam",
            population_served=180000,
            criticality_weight=7.0,
            facility_type="RIVER_CROSSING_HUB",
            supply_capacity=85.0,
            demand_level=55.0,
            emergency_priority=3
        ),
        LogisticsNode(
            node_id="NODE_GTK",
            node_type=NodeType.EMERGENCY_CENTER,
            name="Gangtok Emergency Response Post",
            latitude=27.3389,
            longitude=88.6065,
            district="East Sikkim",
            state="Sikkim",
            population_served=100000,
            criticality_weight=8.0,
            facility_type="MOUNTAIN_EMERGENCY_POST",
            supply_capacity=55.0,
            demand_level=80.0,
            emergency_priority=1
        )
    ]

    nodes_dict = {n.node_id: n for n in nodes_list}
    for n in nodes_list:
        G.add_node(n.node_id, **n.model_dump())

    # Edges (Bidirectional road segments created as pairs)
    edges_raw = [
        # (source, target, road_id, road_name, distance_km, base_time_min, road_type, alt_avail, bridge, terrain_risk, failure_rate)
        ("NODE_GHY", "NODE_TEZ", "NH-27", "NH-27 Guwahati-Tezpur Expressway", 175.0, 180.0, "NATIONAL_HIGHWAY", True, True, 0.2, 0.05),
        ("NODE_GHY", "NODE_SHL", "NH-44", "GS Road / NH-44 Guwahati-Shillong Highway", 98.0, 150.0, "NATIONAL_HIGHWAY", True, True, 0.4, 0.10),
        ("NODE_GHY", "NODE_LUM", "NH-37", "NH-37 Guwahati-Lumding Trunk", 185.0, 210.0, "NATIONAL_HIGHWAY", True, False, 0.2, 0.05),
        ("NODE_SHL", "NODE_SIL", "NH-6", "NH-6 Shillong-Silchar Hill Highway", 215.0, 360.0, "NATIONAL_HIGHWAY", True, True, 0.7, 0.20),
        ("NODE_LUM", "NODE_DPR", "NH-29", "NH-29 Lumding-Dimapur Corridor", 80.0, 110.0, "NATIONAL_HIGHWAY", True, False, 0.3, 0.08),
        ("NODE_DPR", "NODE_KHM", "NH-39", "NH-39 Dimapur-Kohima Road", 74.0, 130.0, "NATIONAL_HIGHWAY", False, True, 0.6, 0.15),
        ("NODE_KHM", "NODE_IMP", "NH-102", "NH-102 Kohima-Imphal Highway", 138.0, 240.0, "NATIONAL_HIGHWAY", False, False, 0.65, 0.18),
        ("NODE_IMP", "NODE_UKH", "NH-702", "NH-702 Imphal-Ukhrul Mountain Corridor", 84.0, 180.0, "STATE_HIGHWAY", False, True, 0.85, 0.30),
        ("NODE_IMP", "NODE_CHP", "NH-150", "NH-150 Imphal-Churachandpur Road", 62.0, 110.0, "STATE_HIGHWAY", False, False, 0.5, 0.12),
        ("NODE_SIL", "NODE_AIZ", "NH-54", "NH-54 Silchar-Aizawl Hill Corridor", 180.0, 330.0, "NATIONAL_HIGHWAY", False, True, 0.75, 0.22),
        ("NODE_SIL", "NODE_AGT", "NH-8", "NH-8 Silchar-Agartala Highway", 250.0, 420.0, "NATIONAL_HIGHWAY", True, True, 0.35, 0.09),
        ("NODE_TEZ", "NODE_ITA", "NH-415", "NH-415 Tezpur-Itanagar Access", 155.0, 220.0, "NATIONAL_HIGHWAY", True, True, 0.45, 0.12),
        ("NODE_GHY", "NODE_GTK", "NH-10", "NH-10 Guwahati-Gangtok Transit", 530.0, 720.0, "NATIONAL_HIGHWAY", True, True, 0.5, 0.15),
    ]

    edges_dict = {}
    for u, v, r_id, r_name, dist, b_time, r_type, alt, bridge, t_risk, f_rate in edges_raw:
        # Edge u -> v
        e_id1 = f"EDGE_{u}_{v}"
        edge1 = LogisticsEdge(
            edge_id=e_id1,
            source_node=u,
            target_node=v,
            road_id=r_id,
            road_name=r_name,
            distance_km=dist,
            base_travel_time_minutes=b_time,
            road_type=r_type,
            capacity=100.0,
            current_status=RoadStatus.OPEN,
            current_speed=dist / (b_time / 60.0),
            risk_score=t_risk * 50.0 + f_rate * 50.0,
            alternate_route_available=alt,
            bridge_present=bridge,
            terrain_risk=t_risk,
            weather_risk=0.1,
            historical_failure_rate=f_rate
        )
        edges_dict[e_id1] = edge1
        G.add_edge(u, v, key=e_id1, **edge1.model_dump())

        # Edge v -> u (reverse direction)
        e_id2 = f"EDGE_{v}_{u}"
        edge2 = LogisticsEdge(
            edge_id=e_id2,
            source_node=v,
            target_node=u,
            road_id=r_id,
            road_name=r_name,
            distance_km=dist,
            base_travel_time_minutes=b_time,
            road_type=r_type,
            capacity=100.0,
            current_status=RoadStatus.OPEN,
            current_speed=dist / (b_time / 60.0),
            risk_score=t_risk * 50.0 + f_rate * 50.0,
            alternate_route_available=alt,
            bridge_present=bridge,
            terrain_risk=t_risk,
            weather_risk=0.1,
            historical_failure_rate=f_rate
        )
        edges_dict[e_id2] = edge2
        G.add_edge(v, u, key=e_id2, **edge2.model_dump())

    return G, nodes_dict, edges_dict
