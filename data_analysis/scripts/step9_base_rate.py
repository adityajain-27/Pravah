#!/usr/bin/env python3
"""
step9_base_rate.py
==================
Step 9 of the Router & ML Feature Sprint:
1. Sets ``disruption_driven_penalty_score = 0.0`` initially for all 585,821 road segments.
2. Computes ``base_rate`` (and ``current_rate = base_rate``) as a function of
   ``[disaster_proneness, ease_of_rerouting, disruption_driven_penalty_score=0]`` and ``base_speed``,
   replacing the deprecated ``static_risk`` column:

     effective_risk = clip(disaster_proneness * (0.75 + 0.25 * (1.0 - ease_of_rerouting)), 0.0, 1.0)
     risk_multiplier = 1.0 + RISK_WEIGHT_SCALE * (effective_risk ** 2) + disruption_driven_penalty_score
     base_rate = (base_speed / 3.6) / risk_multiplier
     current_rate = base_rate

3. Also updates ``data/derived/risk_scores.csv`` (way-level length-weighted ``effective_risk``)
   so ``inject_static_risk.py`` / ``osrm-extract`` in Step 12 initializes OSRM with the exact
   same ``base_rate``.
"""

from __future__ import annotations

import io
import logging
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

if sys.platform == "win32" and hasattr(sys.stdout, "buffer"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", line_buffering=True)
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", line_buffering=True)

DATA_ANALYSIS_DIR = Path(__file__).resolve().parent.parent
MEGA_CSV_PATH = DATA_ANALYSIS_DIR / "data" / "derived" / "segment_features_mega.csv"
RISK_SCORES_CSV_PATH = DATA_ANALYSIS_DIR / "data" / "derived" / "legacy" / "risk_scores.csv"

RISK_WEIGHT_SCALE = 3.0  # Matches RISK_WEIGHT_SCALE in profiles/ner_truck_profile.lua

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%H:%M:%S",
    stream=sys.stdout,
    force=True,
)
log = logging.getLogger("step9_base_rate")


def main() -> None:
    t0 = time.time()
    log.info("━━━ Step 9: Loading %s ━━━", MEGA_CSV_PATH.name)
    df = pd.read_csv(MEGA_CSV_PATH)
    n_segs = len(df)
    log.info("  Loaded %d segments (%d columns)", n_segs, len(df.columns))

    disaster_proneness = df["disaster_proneness"].to_numpy(dtype=np.float32)
    ease_of_rerouting = df["ease_of_rerouting"].to_numpy(dtype=np.float32)
    base_speed = df["base_speed"].to_numpy(dtype=np.float32)

    # 1. Initial disruption_driven_penalty_score = 0.0
    disruption_penalty = np.zeros(n_segs, dtype=np.float32)

    # 2. Combine disaster_proneness and ease_of_rerouting into effective static risk in [0, 1]
    # Hazardous segments with poor rerouting escape (low ease_of_rerouting) carry full 1.0x weight;
    # segments with high ease_of_rerouting are damped to 0.75x.
    reroute_factor = 0.75 + 0.25 * (1.0 - np.clip(ease_of_rerouting, 0.0, 1.0))
    effective_risk = np.clip(disaster_proneness * reroute_factor, 0.0, 1.0).astype(np.float32)

    # 3. Compute OSRM rate (m/s equivalent divided by risk multiplier) matching ner_truck_profile.lua
    risk_multiplier = 1.0 + RISK_WEIGHT_SCALE * (effective_risk ** 2) + disruption_penalty
    base_rate = ((base_speed / 3.6) / risk_multiplier).astype(np.float32)
    current_rate = base_rate.copy()

    df["disruption_driven_penalty_score"] = np.round(disruption_penalty, 4)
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

    # Also update way-level risk_scores.csv for Step 12 OSRM PBF injection
    log.info("━━━ Updating way-level %s for OSRM extraction ━━━", RISK_SCORES_CSV_PATH.name)
    tmp = pd.DataFrame({
        "way_id": df["way_id"],
        "weighted_risk": effective_risk * df["length_m"].to_numpy(dtype=np.float32),
        "length_m": df["length_m"].to_numpy(dtype=np.float32),
    })
    grouped = tmp.groupby("way_id", as_index=False).agg(
        total_weighted_risk=("weighted_risk", "sum"),
        total_len=("length_m", "sum"),
    )
    grouped["risk_score"] = np.round(
        grouped["total_weighted_risk"] / np.maximum(grouped["total_len"], 1.0), 6
    )
    grouped[["way_id", "risk_score"]].to_csv(RISK_SCORES_CSV_PATH, index=False)
    log.info("  ✓ Wrote %d unique ways to %s", len(grouped), RISK_SCORES_CSV_PATH.name)

    print("\n=== STEP 9 BASE RATE & PENALTY SUMMARY ===")
    cols = [
        "disaster_proneness",
        "ease_of_rerouting",
        "disruption_driven_penalty_score",
        "base_speed",
        "base_rate",
        "current_rate",
    ]
    print(df[cols].describe(percentiles=[0.1, 0.25, 0.5, 0.75, 0.9]).round(4).to_string())


if __name__ == "__main__":
    main()
