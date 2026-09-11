#!/usr/bin/env python3
"""
compute_seasonal_weights.py
===========================
Produces a segment-weight CSV that OSRM's osrm-customize reads to apply
a seasonal/live risk multiplier on top of the baseline graph weights.

Output format (OSRM segment-speed-file):
  from_node,to_node,speed
where speed is in km/h.  A near-zero speed (MIN_SPEED) effectively blocks
the edge without setting it literally to 0 (which OSRM rejects).

Conceptual risk layers applied here (all ≥ baseline):
  1. Seasonal monsoon multiplier  — from rainfall data (JSON/API feed)
  2. Confirmed disruption events  — from Module 1 reports (near-zero speed)

This script is designed to run:
  - Daily/hourly via cron (seasonal updates)
  - Event-triggered by Module 1 (disruption events)

For now the rainfall feed is stubbed with a configurable synthetic monsoon
profile; swap in the real IMD API call when available (see _fetch_rainfall()).

Usage
-----
  python pipeline/compute_seasonal_weights.py
  python pipeline/compute_seasonal_weights.py --disruptions disruptions.json
  python pipeline/compute_seasonal_weights.py --month 7        # peak monsoon test
  python pipeline/compute_seasonal_weights.py --dry-run        # print CSV, don't write

Inputs
------
  data/derived/risk_scores.csv           (way_id, risk_score — from preprocess step)
  data/processed/ner_tagged.osrm.edges   (way_id, from_node, to_node — from extract step)
  --disruptions  disruptions.json        (optional: [{lon, lat, radius_m, severity}])

Output
------
  data/derived/segment_weights.csv       (from_node, to_node, speed)
"""

from __future__ import annotations

import argparse
import io
import json
import logging
import math
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import pandas as pd

# Windows UTF-8 fix
if sys.stdout.encoding and sys.stdout.encoding.lower() not in ("utf-8", "utf8"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", line_buffering=True)
if sys.stderr.encoding and sys.stderr.encoding.lower() not in ("utf-8", "utf8"):
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", line_buffering=True)

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SCORES     = REPO_ROOT / "data" / "derived" / "risk_scores.csv"
DEFAULT_EDGE_FILE  = REPO_ROOT / "data" / "processed" / "ner_tagged.osrm.edges"
DEFAULT_OUT        = REPO_ROOT / "data" / "derived" / "segment_weights.csv"
DEFAULT_DISRUPTIONS = None

# OSRM requires speed > 0; near-zero effectively blocks the edge
MIN_SPEED    = 1.0    # km/h — used for confirmed blockages
BASE_SPEED   = 50.0   # km/h — baseline free-flow truck speed (overridden per risk)
MAX_SPEED    = 80.0   # km/h — cap for very low risk segments


def setup_logging(verbose: bool) -> logging.Logger:
    level = logging.DEBUG if verbose else logging.INFO
    fmt = "%(asctime)s  %(levelname)-8s  %(name)s — %(message)s"
    logging.basicConfig(level=level, format=fmt, datefmt="%H:%M:%S",
                        stream=sys.stdout, force=True)
    return logging.getLogger("seasonal_weights")


# ---------------------------------------------------------------------------
# Monsoon profile — stub, swap in real IMD API call
# ---------------------------------------------------------------------------

# Monthly monsoon intensity factors for NER (0=no effect, 1=maximum effect)
# Peak: June–September (months 6–9). These multiply the base risk score.
NER_MONSOON_PROFILE = {
    1: 0.0, 2: 0.0, 3: 0.05, 4: 0.1, 5: 0.2,
    6: 0.7, 7: 1.0, 8: 0.9, 9: 0.6, 10: 0.2,
    11: 0.05, 12: 0.0,
}


def _fetch_rainfall(month: Optional[int] = None) -> float:
    """
    Return a monsoon intensity factor ∈ [0, 1] for the current month.

    TODO: Replace stub with real IMD API call:
      GET https://imdpune.gov.in/api/...
      or scrape https://mausam.imd.gov.in/

    For now returns the synthetic monthly profile.
    """
    if month is None:
        month = datetime.now().month
    return NER_MONSOON_PROFILE.get(month, 0.0)


# ---------------------------------------------------------------------------
# Speed model
# ---------------------------------------------------------------------------

def risk_to_speed(base_risk: float, monsoon_factor: float) -> float:
    """
    Convert base_risk ∈ [0,1] + monsoon_factor ∈ [0,1] → speed in km/h.

    Combined risk = base_risk + monsoon_factor * (1 - base_risk)
      (monsoon amplifies existing risk, not additive beyond 1.0)
    Speed = BASE_SPEED * (1 - combined_risk)^2
      (quadratic — steep drop at high risk, gentle at low risk)
    """
    combined = base_risk + monsoon_factor * (1.0 - base_risk)
    combined = min(combined, 1.0)
    speed = BASE_SPEED * ((1.0 - combined) ** 2)
    return float(max(MIN_SPEED, min(MAX_SPEED, speed)))


# ---------------------------------------------------------------------------
# Disruption events
# ---------------------------------------------------------------------------

def load_disruptions(path: Path, log: logging.Logger) -> List[dict]:
    """
    Load disruption events from a JSON file.
    Expected format:
    [
      {"lon": 93.12, "lat": 24.81, "radius_m": 200, "severity": "blocked"},
      ...
    ]
    severity: "blocked" → MIN_SPEED, "high" → 5 km/h, "medium" → 20 km/h
    """
    if not path.exists():
        log.warning("  Disruptions file not found: %s", path)
        return []
    with open(path, encoding="utf-8") as f:
        events = json.load(f)
    log.info("  Loaded %d disruption events from %s", len(events), path.name)
    return events


SEVERITY_SPEED = {
    "blocked": MIN_SPEED,
    "high":    5.0,
    "medium":  20.0,
    "low":     35.0,
}


# ---------------------------------------------------------------------------
# Load edge lookup (simple CSV parser — same format as osrm-extract output)
# ---------------------------------------------------------------------------

def load_edge_lookup(edge_file: Path, log: logging.Logger
                     ) -> Dict[int, List[Tuple[int, int]]]:
    """
    Return {way_id: [(from_node, to_node), ...]} from the OSRM edge-lookup file.
    Returns empty dict (with warning) if file doesn't exist yet.
    """
    if not edge_file.exists():
        log.warning("  Edge-lookup file not found: %s", edge_file)
        log.warning("  Run osrm-extract first. Returning empty edge map.")
        return {}

    log.info("  Edge file: %s  (%.1f MB)", edge_file.name, edge_file.stat().st_size / 1e6)
    way_edges: Dict[int, List[Tuple[int, int]]] = {}
    n = 0
    with open(edge_file, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split(",") if "," in line else line.split()
            if len(parts) < 3:
                continue
            try:
                wid, fn, tn = int(parts[0]), int(parts[1]), int(parts[2])
                way_edges.setdefault(wid, []).append((fn, tn))
                n += 1
            except ValueError:
                continue
    log.info("  Loaded %d edge mappings for %d ways", n, len(way_edges))
    return way_edges


# ---------------------------------------------------------------------------
# Main computation
# ---------------------------------------------------------------------------

def compute_weights(scores_path: Path, edge_file: Path, out_path: Path,
                    disruptions_path: Optional[Path], month: Optional[int],
                    log: logging.Logger, dry_run: bool) -> None:
    log.info("═" * 60)
    log.info("  NER Router — Compute Seasonal Weights")
    log.info("═" * 60)

    # ── 1. Monsoon factor ────────────────────────────────────────────────
    log.info("━━━ STEP 1: Monsoon factor ━━━")
    monsoon = _fetch_rainfall(month)
    eff_month = month if month else datetime.now().month
    log.info("  Month: %d  →  monsoon_factor=%.2f", eff_month, monsoon)
    log.info("  (stub profile — replace _fetch_rainfall() with real IMD API)")

    # ── 2. Load risk scores ───────────────────────────────────────────────
    log.info("━━━ STEP 2: Loading risk scores ━━━")
    if not scores_path.exists():
        log.error("  ✗ %s not found — run preprocess_static_risk.py first", scores_path)
        sys.exit(1)
    df_scores = pd.read_csv(scores_path, dtype={"way_id": int, "risk_score": float})
    score_map = dict(zip(df_scores["way_id"], df_scores["risk_score"]))
    log.info("  Loaded %d way scores", len(score_map))

    # ── 3. Load edge lookup ───────────────────────────────────────────────
    log.info("━━━ STEP 3: Loading edge-lookup ━━━")
    way_edges = load_edge_lookup(edge_file, log)

    # ── 4. Compute per-edge speeds ────────────────────────────────────────
    log.info("━━━ STEP 4: Computing per-edge speeds ━━━")
    edge_speeds: Dict[Tuple[int, int], float] = {}

    n_matched = 0
    n_unmatched = 0
    for way_id, score in score_map.items():
        edges = way_edges.get(way_id, [])
        if not edges:
            n_unmatched += 1
            continue
        speed = risk_to_speed(score, monsoon)
        for edge in edges:
            edge_speeds[edge] = speed
            n_matched += 1

    log.info("  %d edges with computed speeds  (%d ways not in edge-lookup)",
             len(edge_speeds), n_unmatched)

    # Speed distribution
    import numpy as np
    if edge_speeds:
        speeds = np.array(list(edge_speeds.values()))
        log.info("  Speed stats: min=%.1f  max=%.1f  mean=%.1f  median=%.1f km/h",
                 speeds.min(), speeds.max(), speeds.mean(), np.median(speeds))

    # ── 5. Apply disruption events ────────────────────────────────────────
    log.info("━━━ STEP 5: Disruption events ━━━")
    disruptions = []
    if disruptions_path:
        disruptions = load_disruptions(disruptions_path, log)

    n_disrupted = 0
    if disruptions:
        # Import DisruptionResolver lazily to avoid rtree import error if not installed
        from pipeline.node_id_resolver import NodeIdResolver, DisruptionResolver
        # We need the PBF for geometry — use the tagged PBF if it exists
        pbf = REPO_ROOT / "data" / "raw" / "ner_tagged.osm.pbf"
        if not pbf.exists():
            pbf = REPO_ROOT / "data" / "raw" / "north-eastern-zone-260907.osm.pbf"

        nr = NodeIdResolver(log=log)
        nr._way_edges = way_edges  # inject already-loaded index

        dr = DisruptionResolver(nr, log=log)
        dr.build_index(pbf)

        for event in disruptions:
            lon = event["lon"]
            lat = event["lat"]
            radius_m = event.get("radius_m", 100.0)
            severity = event.get("severity", "blocked")
            speed = SEVERITY_SPEED.get(severity, MIN_SPEED)

            edges = dr.edges_for_point(lon, lat, radius_m)
            for edge in edges:
                edge_speeds[edge] = speed
                n_disrupted += 1
            log.info("  Disruption @(%.4f,%.4f) r=%.0f m sev=%s → %d edges → %.1f km/h",
                     lon, lat, radius_m, severity, len(edges), speed)

    log.info("  %d edge speeds overridden by disruptions", n_disrupted)

    # ── 6. Write CSV ──────────────────────────────────────────────────────
    log.info("━━━ STEP 6: Writing segment-weight CSV ━━━")
    rows = [{"from_node": fn, "to_node": tn, "speed": round(spd, 3)}
            for (fn, tn), spd in edge_speeds.items()]
    df_out = pd.DataFrame(rows)

    if dry_run:
        log.info("  DRY-RUN — printing first 10 rows:")
        print(df_out.head(10).to_string(index=False))
        log.info("  (total: %d rows, not written)", len(df_out))
    else:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        df_out.to_csv(out_path, index=False)
        log.info("  ✓ Written: %s  (%d rows)", out_path, len(df_out))
        log.info("  Next step:  python pipeline/trigger_customize.py")


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--scores", type=Path, default=DEFAULT_SCORES)
    p.add_argument("--edge-file", type=Path, default=DEFAULT_EDGE_FILE)
    p.add_argument("--out", type=Path, default=DEFAULT_OUT)
    p.add_argument("--disruptions", type=Path, default=None,
                   help="JSON file with disruption events [{lon,lat,radius_m,severity}]")
    p.add_argument("--month", type=int, default=None,
                   help="Override month for monsoon profile (1-12)")
    p.add_argument("--dry-run", action="store_true",
                   help="Print CSV preview, do not write file")
    p.add_argument("--verbose", action="store_true")
    return p


def main() -> int:
    args = build_parser().parse_args()
    log = setup_logging(args.verbose)
    compute_weights(
        scores_path=args.scores,
        edge_file=args.edge_file,
        out_path=args.out,
        disruptions_path=args.disruptions,
        month=args.month,
        log=log,
        dry_run=args.dry_run,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
