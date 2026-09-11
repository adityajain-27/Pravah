from pathlib import Path

# ── Spatial constants ────────────────────────────────────────────────────────
HISTORICAL_RADIUS_M = 25_000
TEMPORAL_WINDOW_HOURS = 72

BASE_RADIUS_M = {
    "LANDSLIDE":          300,
    "FLOOD":              1000,
    "ROAD_DAMAGE":        150,
    "ROAD_BLOCKAGE":      250,
    "BRIDGE_DAMAGE":      200,
    "TRAFFIC_DISRUPTION": 400,
    "OTHER":              150,
}

DBSCAN_EPS_METERS = 1_000
DBSCAN_MIN_SAMPLES = 2
FRESHNESS_HALF_LIFE_HOURS = 12

SEGMENT_SCORE_WEIGHTS = {
    "spatial":          .50,
    "severity":         .20,
    "evidence":         .15,
    "agreement":        .10,
    "freshness":        .05,
    "conflict_penalty": .15,
}

METRIC_CRS = "EPSG:32646"

DEFAULT_COLD_START_RADIUS_M = 500
DEFAULT_FLOOD_COLD_START_RADIUS_M = 1_000
TRUSTED_OFFICER_GEO_RELIABILITY = .98
DEFAULT_GEO_RELIABILITY = .70

# NOTE: ROADS_PATH removed — road segments are read from the PostgreSQL
# road_segments table via PostGIS queries in app/db.py.
