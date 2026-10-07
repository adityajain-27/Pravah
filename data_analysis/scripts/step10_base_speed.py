#!/usr/bin/env python3
"""
step10_base_speed.py
====================
Step 10 (Part A — CSV & Lua sync, before DB write) of the Router & ML Feature Sprint:

1. Extracts horizontal road curvature ``curvature_deg_per_km`` (cumulative deflection
   angle in degrees per km) from the exact WKB ``LineString`` vertex coordinates in
   ``data/derived/segments.gpkg`` (0% NULLs across all 585,821 segments).
2. Reads sparse OSM tags (``maxspeed``, ``lanes``, ``tracktype``) from
   ``data/raw/north-eastern-zone-260907.osm.pbf`` where present.
3. Computes the 4-layer truck-aware ``base_speed`` (km/h) and sets
   ``current_speed = base_speed``:
     - Layer A: Highway class baseline speed + maxspeed cap + single-lane (lanes=1) factor
     - Layer B: Surface factor (explicit OSM surface/tracktype tag + highway-class fallback)
     - Layer C: Terrain slope factor f_slope(avg_slope) from 90m MERIT DEM (0% NULLs)
     - Layer D: Horizontal curvature factor f_curvature(curvature_deg_per_km) (0% NULLs)
4. Refreshes ``base_rate`` and ``current_rate = base_rate`` using the updated
   ``ease_of_rerouting``, ``base_speed``, and ``P_class = 2.5`` penalty for ``track``/``service``.
5. Writes ``segment_features_mega.csv`` and updates ``data/derived/risk_scores.csv``
   (with both ``risk_score`` and ``base_truck_speed`` per way for ``ner_truck_profile.lua``).
   Does NOT write to PostgreSQL yet.
"""

from __future__ import annotations

import io
import logging
import re
import sqlite3
import struct
import sys
import time
from pathlib import Path
from typing import Dict, Optional, Set, Tuple

import numpy as np
import osmium
import pandas as pd

if sys.platform == "win32" and hasattr(sys.stdout, "buffer"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", line_buffering=True)
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", line_buffering=True)

DATA_ANALYSIS_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = DATA_ANALYSIS_DIR.parent
GPKG_PATH = DATA_ANALYSIS_DIR / "data" / "derived" / "segments.gpkg"
_PBF_LEGACY = DATA_ANALYSIS_DIR / "data" / "derived" / "legacy" / "north-eastern-zone-260907.osm.pbf"
PBF_PATH = _PBF_LEGACY if _PBF_LEGACY.exists() else (REPO_ROOT / "router" / "data" / "raw" / "ner_tagged.osm.pbf")
MEGA_CSV_PATH = DATA_ANALYSIS_DIR / "data" / "derived" / "segment_features_mega.csv"
RISK_SCORES_CSV_PATH = DATA_ANALYSIS_DIR / "data" / "derived" / "legacy" / "risk_scores.csv"

RISK_WEIGHT_SCALE = 3.0

HIGHWAY_SPEED: Dict[str, float] = {
    "motorway": 75.0,
    "motorway_link": 55.0,
    "trunk": 65.0,
    "trunk_link": 45.0,
    "primary": 55.0,
    "primary_link": 40.0,
    "secondary": 45.0,
    "secondary_link": 35.0,
    "tertiary": 35.0,
    "tertiary_link": 25.0,
    "unclassified": 25.0,
    "residential": 20.0,
    "road": 20.0,
    "service": 15.0,
    "track": 10.0,
}

PAVED_SURFACES = frozenset({"asphalt", "concrete", "paved", "concrete:plates", "concrete:lanes"})
UNPAVED_SURFACES = frozenset({
    "unpaved", "dirt", "gravel", "ground", "earth", "mud",
    "sand", "grass", "cobblestone", "compacted", "fine_gravel", "pebblestone",
})
ROUGH_TRACKTYPES = frozenset({"grade2", "grade3", "grade4", "grade5"})
MAIN_HIGHWAYS = frozenset({
    "motorway", "motorway_link", "trunk", "trunk_link",
    "primary", "primary_link", "secondary", "secondary_link",
    "tertiary", "tertiary_link",
})

_NUM_RE = re.compile(r"^([\d.]+)")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%H:%M:%S",
    stream=sys.stdout,
    force=True,
)
log = logging.getLogger("step10_base_speed")


def _parse_number(s: Optional[str]) -> Optional[float]:
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        m = _NUM_RE.match(s)
        return float(m.group(1)) if m else None


class _WaySpeedTagHandler(osmium.SimpleHandler):
    """Extracts maxspeed, lanes, and tracktype for valid highway ways from the PBF."""

    def __init__(self, valid_ways: Set[int]) -> None:
        super().__init__()
        self.valid_ways = valid_ways
        self.maxspeed: Dict[int, float] = {}
        self.lanes: Dict[int, float] = {}
        self.tracktype: Dict[int, str] = {}

    def way(self, w: osmium.osm.Way) -> None:
        wid = w.id
        if wid not in self.valid_ways:
            return
        ms = _parse_number(w.tags.get("maxspeed"))
        if ms is not None and ms > 0:
            self.maxspeed[wid] = ms
        ln = _parse_number(w.tags.get("lanes"))
        if ln is not None and ln > 0:
            self.lanes[wid] = ln
        tt = w.tags.get("tracktype")
        if tt:
            self.tracktype[wid] = tt.lower()


def compute_segment_curvatures(gpkg_path: Path, gpkg_ids: list[str]) -> np.ndarray:
    """
    Computes horizontal curvature (cumulative absolute turn deflection angle in deg/km)
    for every physical segment from the WKB LineString geometry in segments.gpkg.
    """
    log.info("━━━ Computing in-segment horizontal curvature from %s ━━━", gpkg_path.name)
    conn = sqlite3.connect(str(gpkg_path))
    cur = conn.cursor()
    cur.execute("SELECT segment_id, geometry FROM segments")

    geom_map: Dict[str, float] = {}
    for sid, blob in cur:
        n_pts = struct.unpack_from("<I", blob, 13)[0]
        if n_pts < 3:
            geom_map[sid] = 0.0
            continue
        coords = np.frombuffer(blob, dtype=np.float64, count=n_pts * 2, offset=17).reshape(n_pts, 2)
        # Convert lon/lat deltas to local meters (~26 deg N in NER: cos(26 deg) ~ 0.8988)
        dx = np.diff(coords[:, 0]) * 99960.0
        dy = np.diff(coords[:, 1]) * 111132.0
        seg_lens = np.hypot(dx, dy)
        total_len_m = float(seg_lens.sum())
        if total_len_m < 5.0:
            geom_map[sid] = 0.0
            continue

        # Filter out degenerate micro-steps (< 1m)
        valid = seg_lens >= 1.0
        if valid.sum() < 2:
            geom_map[sid] = 0.0
            continue
        headings = np.degrees(np.arctan2(dy[valid], dx[valid]))
        dtheta = np.abs(np.diff(headings))
        dtheta = np.where(dtheta > 180.0, 360.0 - dtheta, dtheta)
        total_deg = float(dtheta.sum())
        deg_per_km = total_deg / max(total_len_m / 1000.0, 0.02)
        geom_map[sid] = min(deg_per_km, 1500.0)

    conn.close()
    curv_arr = np.array([geom_map.get(sid, 0.0) for sid in gpkg_ids], dtype=np.float32)
    log.info(
        "  ✓ Computed curvature_deg_per_km across %d segments (mean=%.1f deg/km, p90=%.1f deg/km)",
        len(curv_arr),
        float(curv_arr.mean()),
        float(np.percentile(curv_arr, 90)),
    )
    return curv_arr


def main() -> None:
    t0 = time.time()
    log.info("━━━ Step 10 (CSV + Lua Sync): Loading %s ━━━", MEGA_CSV_PATH.name)
    df = pd.read_csv(MEGA_CSV_PATH)
    n_segs = len(df)
    log.info("  Loaded %d segments (%d columns)", n_segs, len(df.columns))

    gpkg_ids = df["gpkg_segment_id"].astype(str).tolist()
    way_ids = df["way_id"].to_numpy(dtype=np.int64)
    highways = df["highway"].astype(str).str.lower().to_numpy()
    surfaces = df["surface"].fillna("").astype(str).str.lower().to_numpy()
    avg_slope = df["avg_slope"].to_numpy(dtype=np.float32)

    # 1. Compute horizontal curvature from segments.gpkg LineStrings
    curvature_deg_per_km = compute_segment_curvatures(GPKG_PATH, gpkg_ids)

    # 2. Scan PBF for maxspeed, lanes, tracktype
    log.info("━━━ Scanning %s for maxspeed, lanes, and tracktype tags ━━━", PBF_PATH.name)
    valid_ways_set = set(np.unique(way_ids).tolist())
    handler = _WaySpeedTagHandler(valid_ways_set)
    handler.apply_file(str(PBF_PATH), locations=False)
    log.info(
        "  ✓ PBF scan complete: maxspeed=%d ways, lanes=%d ways, tracktype=%d ways",
        len(handler.maxspeed),
        len(handler.lanes),
        len(handler.tracktype),
    )

    # 3. Compute 4-layer truck-aware base_speed
    log.info("━━━ Computing 4-layer truck-aware base_speed ━━━")
    v_highway = np.array([HIGHWAY_SPEED.get(h, 20.0) for h in highways], dtype=np.float32)

    # Apply maxspeed cap where present
    maxspeed_arr = np.array([handler.maxspeed.get(int(w), np.nan) for w in way_ids], dtype=np.float32)
    has_maxspeed = ~np.isnan(maxspeed_arr)
    v_highway = np.where(has_maxspeed & (maxspeed_arr < v_highway), maxspeed_arr, v_highway)

    # Apply single-lane (lanes == 1) 0.85x factor on main roads
    lanes_arr = np.array([handler.lanes.get(int(w), np.nan) for w in way_ids], dtype=np.float32)
    is_main = np.isin(highways, list(MAIN_HIGHWAYS))
    single_lane_main = is_main & (lanes_arr <= 1.0)
    v_highway = np.where(single_lane_main, v_highway * 0.85, v_highway)

    # Layer B: Surface factor f_surface
    tracktype_arr = np.array([handler.tracktype.get(int(w), "") for w in way_ids], dtype=object)
    is_explicit_paved = np.isin(surfaces, list(PAVED_SURFACES))
    is_explicit_unpaved = np.isin(surfaces, list(UNPAVED_SURFACES)) | np.isin(tracktype_arr, list(ROUGH_TRACKTYPES))
    is_track = highways == "track"

    # Default surface factor when surface is NULL:
    # - Main highways (trunk/primary/secondary/tertiary): 1.00
    # - Track: 1.00 (already 10 km/h unpaved base speed in HIGHWAY_SPEED, unless explicitly paved)
    # - Local rural (unclassified/residential/road/service): 0.90 semi-paved fallback
    f_surface = np.where(is_main | is_track, 1.00, 0.90).astype(np.float32)
    f_surface = np.where(is_explicit_paved, 1.00, f_surface)
    # Don't double-penalize track unless it's a non-track with explicit unpaved tag
    f_surface = np.where(is_explicit_unpaved & (~is_track), 0.65, f_surface)

    # Layer C: DEM Slope factor f_slope(avg_slope) in [0.40, 1.00]
    f_slope = np.clip(1.0 - 0.06 * np.maximum(avg_slope - 2.0, 0.0), 0.40, 1.00).astype(np.float32)

    # Layer D: In-segment horizontal curvature factor f_curvature in [0.65, 1.00]
    f_curvature = np.clip(
        1.0 - 0.0012 * np.maximum(curvature_deg_per_km - 30.0, 0.0), 0.65, 1.00
    ).astype(np.float32)

    base_speed = np.clip(v_highway * f_surface * f_slope * f_curvature, 5.0, 75.0).astype(np.float32)
    current_speed = base_speed.copy()

    # 4. Refresh base_rate and current_rate using updated ease_of_rerouting and base_speed
    disaster_proneness = df["disaster_proneness"].to_numpy(dtype=np.float32)
    ease_of_rerouting = df["ease_of_rerouting"].to_numpy(dtype=np.float32)
    disruption_penalty = df["disruption_driven_penalty_score"].to_numpy(dtype=np.float32)

    reroute_factor = 0.75 + 0.25 * (1.0 - np.clip(ease_of_rerouting, 0.0, 1.0))
    effective_risk = np.clip(disaster_proneness * reroute_factor, 0.0, 1.0).astype(np.float32)

    # Class routing penalty (2.5x weight multiplier on track/service so trucks only use them for last-mile access)
    is_minor_access = np.isin(highways, ["track", "service"])
    class_penalty = np.where(is_minor_access, 2.5, 1.0).astype(np.float32)

    risk_multiplier = (1.0 + RISK_WEIGHT_SCALE * (effective_risk ** 2) + disruption_penalty) * class_penalty
    base_rate = ((base_speed / 3.6) / risk_multiplier).astype(np.float32)
    current_rate = base_rate.copy()

    df["curvature_deg_per_km"] = np.round(curvature_deg_per_km, 2)
    df["base_speed"] = np.round(base_speed, 2)
    df["current_speed"] = np.round(current_speed, 2)
    df["base_rate"] = np.round(base_rate, 4)
    df["current_rate"] = np.round(current_rate, 4)

    df.to_csv(MEGA_CSV_PATH, index=False)
    log.info(
        "  ✓ Updated %s (%d rows × %d cols, %.1f MB) in %.1fs",
        MEGA_CSV_PATH.name,
        len(df),
        len(df.columns),
        MEGA_CSV_PATH.stat().st_size / 1e6,
        time.time() - t0,
    )

    # 5. Update way-level risk_scores.csv with both risk_score and base_truck_speed
    log.info("━━━ Updating way-level %s (risk_score + base_truck_speed) ━━━", RISK_SCORES_CSV_PATH.name)
    lengths = np.maximum(df["length_m"].to_numpy(dtype=np.float32), 1.0)
    tmp = pd.DataFrame({
        "way_id": way_ids,
        "weighted_risk": effective_risk * lengths,
        "weighted_speed": base_speed * lengths,
        "length_m": lengths,
    })
    grouped = tmp.groupby("way_id", as_index=False).agg(
        total_weighted_risk=("weighted_risk", "sum"),
        total_weighted_speed=("weighted_speed", "sum"),
        total_len=("length_m", "sum"),
    )
    grouped["risk_score"] = np.round(grouped["total_weighted_risk"] / grouped["total_len"], 6)
    grouped["base_truck_speed"] = np.round(grouped["total_weighted_speed"] / grouped["total_len"], 2)
    grouped[["way_id", "risk_score", "base_truck_speed"]].to_csv(RISK_SCORES_CSV_PATH, index=False)
    log.info("  ✓ Wrote %d unique ways to %s", len(grouped), RISK_SCORES_CSV_PATH.name)

    print("\n=== STEP 10 TRUCK-AWARE BASE SPEED & BASE RATE SUMMARY ===")
    cols = [
        "avg_slope",
        "curvature_deg_per_km",
        "base_speed",
        "current_speed",
        "ease_of_rerouting",
        "base_rate",
        "current_rate",
    ]
    print(df[cols].describe(percentiles=[0.1, 0.25, 0.5, 0.75, 0.9]).round(4).to_string())


if __name__ == "__main__":
    main()
