from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone


def get_half_life_hours(incident_type: str, severity: str) -> float:
    """Get the decay half-life in hours for a given incident and severity."""
    if incident_type == "TRAFFIC_DISRUPTION":
        return 0.75
    if incident_type == "ROAD_DAMAGE":
        return 48.0
    if incident_type == "OTHER":
        return 12.0

    table = {
        ("ROAD_BLOCKAGE", "LOW"): 2.0,
        ("ROAD_BLOCKAGE", "MODERATE"): 6.0,
        ("ROAD_BLOCKAGE", "HIGH"): 18.0,
        ("ROAD_BLOCKAGE", "CRITICAL"): 18.0,
        ("LANDSLIDE", "LOW"): 8.0,
        ("LANDSLIDE", "MODERATE"): 24.0,
        ("LANDSLIDE", "HIGH"): 96.0,
        ("LANDSLIDE", "CRITICAL"): 96.0,
        ("FLOOD", "LOW"): 3.0,
        ("FLOOD", "MODERATE"): 12.0,
        ("FLOOD", "HIGH"): 48.0,
        ("FLOOD", "CRITICAL"): 48.0,
        ("BRIDGE_DAMAGE", "MODERATE"): 72.0,
        ("BRIDGE_DAMAGE", "HIGH"): 720.0,
        ("BRIDGE_DAMAGE", "CRITICAL"): 720.0,
    }
    return table.get((incident_type, severity), 24.0)


def get_clearance_hours(incident_type: str, severity: str) -> float:
    """Get the expected clearance time in hours."""
    if incident_type == "TRAFFIC_DISRUPTION":
        return 4.0
    if incident_type == "ROAD_DAMAGE":
        return 96.0
    if incident_type == "OTHER":
        return 24.0

    table = {
        ("ROAD_BLOCKAGE", "LOW"): 6.0,
        ("ROAD_BLOCKAGE", "MODERATE"): 18.0,
        ("ROAD_BLOCKAGE", "HIGH"): 72.0,
        ("ROAD_BLOCKAGE", "CRITICAL"): 72.0,
        ("LANDSLIDE", "LOW"): 24.0,
        ("LANDSLIDE", "MODERATE"): 72.0,
        ("LANDSLIDE", "HIGH"): 336.0,
        ("LANDSLIDE", "CRITICAL"): 336.0,
        ("FLOOD", "LOW"): 8.0,
        ("FLOOD", "MODERATE"): 48.0,
        ("FLOOD", "HIGH"): 504.0,
        ("FLOOD", "CRITICAL"): 504.0,
        ("BRIDGE_DAMAGE", "MODERATE"): 168.0,
        ("BRIDGE_DAMAGE", "HIGH"): 8760.0,
        ("BRIDGE_DAMAGE", "CRITICAL"): 8760.0,
    }
    return table.get((incident_type, severity), 72.0)


def compute_estimated_clearance(reported_at: datetime, incident_type: str, severity: str) -> datetime:
    """Compute the estimated clearance time."""
    hours = get_clearance_hours(incident_type, severity)
    return reported_at + timedelta(hours=hours)


def apply_decay(
    alpha_0: float, reported_at: datetime, now: datetime, incident_type: str, severity: str
) -> float:
    """Apply decay model to compute the current alpha value."""
    if now < reported_at:
        return alpha_0

    elapsed_hours = (now - reported_at).total_seconds() / 3600.0
    clearance = get_clearance_hours(incident_type, severity)

    if elapsed_hours >= clearance:
        return 1.0

    tau = get_half_life_hours(incident_type, severity)
    if tau <= 0:
        return 1.0

    alpha = 1.0 - (1.0 - alpha_0) * math.exp(-math.log(2) * elapsed_hours / tau)
    return max(0.0, min(1.0, alpha))
