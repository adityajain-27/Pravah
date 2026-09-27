from __future__ import annotations


def get_disruption_severity(incident_type: str, severity: str, vehicle_class: str = "TRUCK") -> float:
    """Get the disruption severity score D_s (0-1)."""
    table = {
        ("ROAD_BLOCKAGE", "CRITICAL"): 1.0,
        ("ROAD_BLOCKAGE", "HIGH"): 1.0,
        ("ROAD_BLOCKAGE", "MODERATE"): 0.80,
        ("ROAD_BLOCKAGE", "LOW"): 0.30,
        ("LANDSLIDE", "CRITICAL"): 1.0,
        ("LANDSLIDE", "HIGH"): 1.0,
        ("LANDSLIDE", "MODERATE"): 0.70,
        ("LANDSLIDE", "LOW"): 0.25,
        ("FLOOD", "CRITICAL"): 1.0,
        ("FLOOD", "HIGH"): 1.0,
        ("FLOOD", "MODERATE"): 0.60,
        ("FLOOD", "LOW"): 0.20,
        ("BRIDGE_DAMAGE", "CRITICAL"): 1.0,
        ("BRIDGE_DAMAGE", "HIGH"): 1.0,
        ("BRIDGE_DAMAGE", "MODERATE"): 0.85,
        ("BRIDGE_DAMAGE", "LOW"): 0.30,
        ("ROAD_DAMAGE", "CRITICAL"): 0.90,
        ("ROAD_DAMAGE", "HIGH"): 0.70,
        ("ROAD_DAMAGE", "MODERATE"): 0.40,
        ("ROAD_DAMAGE", "LOW"): 0.15,
        ("TRAFFIC_DISRUPTION", "HIGH"): 0.60,
        ("TRAFFIC_DISRUPTION", "MODERATE"): 0.30,
        ("TRAFFIC_DISRUPTION", "LOW"): 0.10,
    }

    if incident_type == "OTHER":
        return 0.20
    if severity == "UNKNOWN":
        return 0.30

    return table.get((incident_type, severity), 0.30)


def get_alpha_floor(incident_type: str, severity: str, vehicle_class: str = "TRUCK") -> float | None:
    """Get the alpha floor for the given incident and severity."""
    if vehicle_class != "TRUCK":
        return None

    table = {
        ("ROAD_BLOCKAGE", "CRITICAL"): 0.0,
        ("ROAD_BLOCKAGE", "HIGH"): 0.0,
        ("LANDSLIDE", "CRITICAL"): 0.0,
        ("LANDSLIDE", "HIGH"): 0.0,
        ("FLOOD", "CRITICAL"): 0.0,
        ("FLOOD", "HIGH"): 0.0,
        ("BRIDGE_DAMAGE", "CRITICAL"): 0.0,
        ("BRIDGE_DAMAGE", "HIGH"): 0.0,
    }
    return table.get((incident_type, severity), None)


def compute_alpha(
    incident_type: str, severity: str, confidence_score: float, vehicle_class: str = "TRUCK"
) -> float:
    """Compute the alpha speed modifier."""
    d_s = get_disruption_severity(incident_type, severity, vehicle_class)
    floor = get_alpha_floor(incident_type, severity, vehicle_class)

    alpha = 1.0 - (d_s * confidence_score)
    if floor is not None:
        alpha = max(floor, alpha)

    alpha = max(0.0, min(1.0, alpha))
    return round(alpha, 4)
