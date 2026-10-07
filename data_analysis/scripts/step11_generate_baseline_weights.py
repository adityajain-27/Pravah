#!/usr/bin/env python3
"""
step11_generate_baseline_weights.py
===================================
Generates ``router/data/processed/segment_weights_part1.csv`` .. ``part6.csv`` — the
headerless 4-column CSVs (``from_node,to_node,base_speed,base_rate``) consumed by
``osrm-customize --segment-speed-file /processed/segment_weights_part1.csv ...``
immediately after ``osrm-partition``.

Why consecutive OSM node pairs?
-------------------------------
OSRM's ``--segment-speed-file`` matches consecutive OSM node pairs ``(u, v)`` along
each way's original geometry (not just intersection endpoints). Using ``way_nodes``
from ``segments.gpkg`` together with ``(way_id, from_pos, to_pos, oneway, base_speed,
base_rate)`` from ``segment_features_mega.csv`` emits every directed consecutive
OSM node pair for every segment in the NER truck network.
"""

from __future__ import annotations

import sqlite3
import time
from collections import defaultdict
from pathlib import Path
from typing import Dict, List

import numpy as np
import pandas as pd

DATA_ANALYSIS_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = DATA_ANALYSIS_DIR.parent
GPKG_PATH = DATA_ANALYSIS_DIR / "data" / "derived" / "segments.gpkg"
MEGA_CSV_PATH = DATA_ANALYSIS_DIR / "data" / "derived" / "segment_features_mega.csv"
OUT_DIR = REPO_ROOT / "router" / "data" / "processed"
NUM_PARTS = 6


def main() -> None:
    t0 = time.time()
    print("=" * 72)
    print("  Step 11: Generating 4-Column Baseline Segment Weights (6 Parts)")
    print("=" * 72)

    # 1. Load way_nodes from segments.gpkg: way_id -> list of node_ids ordered by position
    print(f"1. Loading way_nodes from {GPKG_PATH.name} ...")
    con = sqlite3.connect(str(GPKG_PATH))
    cur = con.execute("SELECT way_id, position, node_id FROM way_nodes ORDER BY way_id, position")
    way_nodes: Dict[int, List[int]] = defaultdict(list)
    for wid, _pos, nid in cur:
        way_nodes[int(wid)].append(int(nid))
    con.close()
    print(f"   Loaded node sequences for {len(way_nodes):,} ways ({time.time() - t0:.1f}s)")

    # 2. Load segment_features_mega.csv
    t1 = time.time()
    print(f"2. Loading {MEGA_CSV_PATH.name} ...")
    cols = ["way_id", "from_position", "to_position", "oneway", "base_speed", "base_rate"]
    df = pd.read_csv(MEGA_CSV_PATH, usecols=cols)
    print(f"   Loaded {len(df):,} segments ({time.time() - t1:.1f}s)")

    # 3. Expand each segment into consecutive directed OSM node pairs (u, v, base_speed, base_rate)
    t2 = time.time()
    print(f"3. Expanding segments into {NUM_PARTS} part files ...")

    way_ids = df["way_id"].to_numpy(dtype=np.int64)
    from_pos = df["from_position"].to_numpy(dtype=np.int32)
    to_pos = df["to_position"].to_numpy(dtype=np.int32)
    oneways = df["oneway"].fillna("no").astype(str).to_numpy()
    base_speeds = np.maximum(1.0, np.round(df["base_speed"].to_numpy(dtype=np.float64), 2))
    base_rates = np.maximum(0.01, np.round(df["base_rate"].to_numpy(dtype=np.float64), 4))

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    part_paths = [OUT_DIR / f"segment_weights_part{p}.csv" for p in range(1, NUM_PARTS + 1)]
    part_files = [open(p, "w", encoding="utf-8", newline="\n") for p in part_paths]
    part_bufs: List[List[str]] = [[] for _ in range(NUM_PARTS)]

    seen_pairs = set()
    total_written = 0

    try:
        for i in range(len(df)):
            wid = int(way_ids[i])
            nodes = way_nodes.get(wid)
            if not nodes:
                continue

            p_start = min(int(from_pos[i]), int(to_pos[i]))
            p_end = max(int(from_pos[i]), int(to_pos[i]))
            seg_nodes = nodes[p_start : p_end + 1]
            if len(seg_nodes) < 2:
                continue

            ow = oneways[i].lower()
            spd_str = f"{base_speeds[i]:.2f}"
            rt_str = f"{base_rates[i]:.4f}"

            # Forward direction along way (unless oneway == '-1')
            if ow != "-1":
                for k in range(len(seg_nodes) - 1):
                    u, v = seg_nodes[k], seg_nodes[k + 1]
                    if u == v:
                        continue
                    pair = (u, v)
                    if pair not in seen_pairs:
                        seen_pairs.add(pair)
                        p_idx = total_written % NUM_PARTS
                        part_bufs[p_idx].append(f"{u},{v},{spd_str},{rt_str}\n")
                        total_written += 1

            # Backward direction along way (unless oneway == 'yes')
            if ow != "yes":
                for k in range(len(seg_nodes) - 1, 0, -1):
                    u, v = seg_nodes[k], seg_nodes[k - 1]
                    if u == v:
                        continue
                    pair = (u, v)
                    if pair not in seen_pairs:
                        seen_pairs.add(pair)
                        p_idx = total_written % NUM_PARTS
                        part_bufs[p_idx].append(f"{u},{v},{spd_str},{rt_str}\n")
                        total_written += 1

            if total_written % 300_000 == 0 and total_written > 0:
                for p_idx in range(NUM_PARTS):
                    if part_bufs[p_idx]:
                        part_files[p_idx].writelines(part_bufs[p_idx])
                        part_bufs[p_idx].clear()

        for p_idx in range(NUM_PARTS):
            if part_bufs[p_idx]:
                part_files[p_idx].writelines(part_bufs[p_idx])
                part_bufs[p_idx].clear()
    finally:
        for pf in part_files:
            pf.close()

    print(f"   Expanded & wrote {total_written:,} directed OSM node pairs in {time.time() - t2:.1f}s")
    print("=" * 72)
    for p in part_paths:
        sz_mb = p.stat().st_size / (1024 * 1024)
        print(f"  {p.name}: {sz_mb:.2f} MB")
    print("=" * 72)


if __name__ == "__main__":
    main()
