#!/usr/bin/env python3
"""
step7_disaster_proneness.py
===========================
Step 7 of the Router & ML Feature Sprint:
Computes ``disaster_proneness`` in [0, 1] for all 585,821 road segments from
``landslide_risk`` (L) and ``flood_risk`` (F) in ``data/derived/segment_features_mega.csv``
using the dominance-gated cumulative formula (Step 6):

  Let M = max(L, F), m = min(L, F), and r = m / M (0 if M == 0).
  With comparability ratio threshold tau = 0.40:
    - Case 2 (Heavily one-sided, r <= 0.40):
        disaster_proneness = M
    - Case 1 (Comparable magnitudes, r > 0.40):
        w(r) = (r - 0.40) / 0.60
        disaster_proneness = M + w(r) * m * (1 - M)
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

TAU = 0.40

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%H:%M:%S",
    stream=sys.stdout,
    force=True,
)
log = logging.getLogger("step7_disaster_proneness")


def main() -> None:
    t0 = time.time()
    log.info("━━━ Loading %s ━━━", MEGA_CSV_PATH.name)
    df = pd.read_csv(MEGA_CSV_PATH)
    n_segs = len(df)

    L = df["landslide_risk"].to_numpy(dtype=np.float32)
    F = df["flood_risk"].to_numpy(dtype=np.float32)

    M = np.maximum(L, F)
    m = np.minimum(L, F)

    r = np.where(M > 1e-6, m / np.maximum(M, 1e-6), 0.0)
    w = np.clip((r - TAU) / (1.0 - TAU), 0.0, 1.0)

    disaster_proneness = np.clip(M + w * m * (1.0 - M), 0.0, 1.0).astype(np.float32)
    df["disaster_proneness"] = np.round(disaster_proneness, 4)

    df.to_csv(MEGA_CSV_PATH, index=False)
    log.info(
        "  ✓ Updated %s (%d rows × %d cols, %.1f MB) in %.1fs",
        MEGA_CSV_PATH.name, len(df), len(df.columns), MEGA_CSV_PATH.stat().st_size / 1e6, time.time() - t0,
    )

    comparable_mask = (M > 0.05) & (r > TAU)
    landslide_dom = (L > F) & (r <= TAU) & (M > 0.0)
    flood_dom = (F >= L) & (r <= TAU) & (M > 0.0)
    zero_mask = M == 0.0

    print("\n=== STEP 7 DISASTER PRONENESS BREAKDOWN ===")
    print(f"Total segments:                                      {n_segs:,}")
    print(f"  Zero risk (both L == 0 and F == 0):                {int(zero_mask.sum()):,} ({100.0 * zero_mask.mean():.2f}%)")
    print(f"  One-sided Flood dominant (r <= 0.40):              {int(flood_dom.sum()):,} ({100.0 * flood_dom.mean():.2f}%)")
    print(f"  One-sided Landslide dominant (r <= 0.40):          {int(landslide_dom.sum()):,} ({100.0 * landslide_dom.mean():.2f}%)")
    print(f"  Comparable Dual-Hazard boost (r > 0.40, M > 0.05): {int(comparable_mask.sum()):,} ({100.0 * comparable_mask.mean():.2f}%)")

    cols = ["landslide_risk", "flood_risk", "disaster_proneness"]
    print("\n--- Summary Statistics Across All 585,821 Segments ---")
    print(df[cols].describe(percentiles=[0.1, 0.25, 0.5, 0.75, 0.9, 0.95]).round(4).to_string())


if __name__ == "__main__":
    main()
