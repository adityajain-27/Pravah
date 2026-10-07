#!/usr/bin/env python3
"""
step8_ease_of_rerouting.py
==========================
Step 8 of the Router & ML Feature Sprint:
Computes topological rerouting features for all 585,821 road segments in
``data/derived/segment_features_mega.csv``, ensuring that ``track`` and ``service``
segments do NOT count as valid truck escape branches for main/local truck roads:

  1. ``shared_node_segments_count`` (int):
     Number of other truck-capable road segments incident to either ``from_node_id``
     or ``to_node_id``.

  2. ``dist_to_uturn_m`` (float):
     Shortest distance (in meters) along the truck-capable road network from the
     segment to reach a valid truck branching junction (``truck_deg >= 3``),
     accounting for ``oneway`` directionality and degree-2 chains (capped at 20,000 m).

  3. ``ease_of_rerouting`` (float in [0, 1]):
     Combined topological ease of switching to an alternative truck-capable path
     if blocked ahead (1.0 = dense intersection with immediate escape;
     0.0 = isolated corridor/dead-end).
"""

from __future__ import annotations

import heapq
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

MAX_UTURN_DIST_M = 20000.0
DIST_DECAY_SCALE_M = 1000.0

# Non-reroutable minor ways: a 16-tonne truck on a highway cannot treat a dirt forest track
# or parking/building service driveway as a valid escape branch.
NON_REROUTABLE_CLASSES = frozenset({"track", "service"})

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%H:%M:%S",
    stream=sys.stdout,
    force=True,
)
log = logging.getLogger("step8_ease_of_rerouting")


def main() -> None:
    t0 = time.time()
    log.info("━━━ Step 8: Loading %s ━━━", MEGA_CSV_PATH.name)
    df = pd.read_csv(MEGA_CSV_PATH)
    n_segs = len(df)
    log.info("  Loaded %d segments (%d columns)", n_segs, len(df.columns))

    u_nodes = df["from_node_id"].to_numpy(dtype=np.int64)
    v_nodes = df["to_node_id"].to_numpy(dtype=np.int64)
    lengths = np.maximum(df["length_m"].to_numpy(dtype=np.float32), 1.0)
    oneway_raw = df["oneway"].astype(str).str.lower().to_numpy()
    highways = df["highway"].astype(str).str.lower().to_numpy()
    is_bridge = df["is_bridge"].to_numpy(dtype=np.int8)
    is_tunnel = df["is_tunnel"].to_numpy(dtype=np.int8)

    # Identify truck-reroutable segments (excluding track and service)
    is_truck_reroutable = ~np.isin(highways, list(NON_REROUTABLE_CLASSES))
    log.info(
        "  Truck-reroutable segments: %d (%.2f%%) | Excluded track/service: %d (%.2f%%)",
        int(is_truck_reroutable.sum()),
        100.0 * float(is_truck_reroutable.mean()),
        int((~is_truck_reroutable).sum()),
        100.0 * float((~is_truck_reroutable).mean()),
    )

    # Map unique node IDs to contiguous 0..N_nodes-1 indices
    log.info("━━━ Building truck-valid road graph & computing node degrees ━━━")
    all_nodes, inv = np.unique(np.concatenate([u_nodes, v_nodes]), return_inverse=True)
    n_nodes = len(all_nodes)
    u_idx = inv[:n_segs]
    v_idx = inv[n_segs:]

    # Truck-capable incident segment count per node (only counting truck-reroutable segments)
    truck_node_deg = np.zeros(n_nodes, dtype=np.int32)
    np.add.at(truck_node_deg, u_idx[is_truck_reroutable], 1)
    np.add.at(truck_node_deg, v_idx[is_truck_reroutable], 1)

    # 1. shared_node_segments_count:
    # - If this segment is itself truck-reroutable, it contributes 1 to truck_node_deg[u] and 1 to truck_node_deg[v],
    #   so other truck-reroutable segments sharing u or v = truck_node_deg[u] + truck_node_deg[v] - 2.
    # - If this segment is a track/service, it did not contribute to truck_node_deg, so the number of
    #   truck-reroutable segments touching its endpoints is truck_node_deg[u] + truck_node_deg[v].
    self_contrib = np.where(is_truck_reroutable, 2, 0)
    shared_count = np.maximum(truck_node_deg[u_idx] + truck_node_deg[v_idx] - self_contrib, 0).astype(np.int32)

    log.info(
        "  Unique graph nodes: %d | Truck-valid branching junctions (truck_deg >= 3): %d (%.2f%%)",
        n_nodes,
        int((truck_node_deg >= 3).sum()),
        100.0 * float((truck_node_deg >= 3).mean()),
    )

    # 2. Multi-source Dijkstra from all truck-valid branching junctions (truck_deg >= 3)
    log.info("━━━ Running multi-source Dijkstra to nearest truck-valid junction (truck_deg >= 3) ━━━")
    is_oneway_fwd = np.isin(oneway_raw, ["yes", "true", "1"])
    is_oneway_rev = oneway_raw == "-1"

    rev_src_list = []
    rev_dst_list = []
    rev_w_list = []

    fwd_mask = ~is_oneway_rev
    rev_src_list.append(v_idx[fwd_mask])
    rev_dst_list.append(u_idx[fwd_mask])
    rev_w_list.append(lengths[fwd_mask])

    bwd_mask = ~is_oneway_fwd
    rev_src_list.append(u_idx[bwd_mask])
    rev_dst_list.append(v_idx[bwd_mask])
    rev_w_list.append(lengths[bwd_mask])

    rev_src = np.concatenate(rev_src_list)
    rev_dst = np.concatenate(rev_dst_list)
    rev_w = np.concatenate(rev_w_list)

    order = np.argsort(rev_src, kind="mergesort")
    rev_src = rev_src[order]
    rev_dst = rev_dst[order]
    rev_w = rev_w[order]

    indptr = np.zeros(n_nodes + 1, dtype=np.int64)
    np.add.at(indptr[1:], rev_src, 1)
    indptr = np.cumsum(indptr)

    dist_to_junc = np.full(n_nodes, MAX_UTURN_DIST_M, dtype=np.float32)
    junction_nodes = np.flatnonzero(truck_node_deg >= 3)
    dist_to_junc[junction_nodes] = 0.0

    pq: list[tuple[float, int]] = [(0.0, int(j)) for j in junction_nodes]
    heapq.heapify(pq)

    visited_pops = 0
    while pq:
        d_u, u = heapq.heappop(pq)
        if d_u > dist_to_junc[u]:
            continue
        visited_pops += 1
        start, end = indptr[u], indptr[u + 1]
        for idx in range(start, end):
            v = int(rev_dst[idx])
            nd = d_u + float(rev_w[idx])
            if nd < dist_to_junc[v]:
                dist_to_junc[v] = nd
                heapq.heappush(pq, (nd, v))

    log.info("  ✓ Multi-source Dijkstra completed (%d node expansions)", visited_pops)

    dist_via_v = np.where(fwd_mask, dist_to_junc[v_idx] + 0.5 * lengths, MAX_UTURN_DIST_M)
    dist_via_u = np.where(bwd_mask, dist_to_junc[u_idx] + 0.5 * lengths, MAX_UTURN_DIST_M)
    dist_to_uturn_m = np.minimum(dist_via_v, dist_via_u)

    dead_end_mask = (truck_node_deg[u_idx] <= 1) | (truck_node_deg[v_idx] <= 1)
    dist_to_uturn_m = np.where(dead_end_mask, dist_to_uturn_m + 0.5 * lengths, dist_to_uturn_m)
    dist_to_uturn_m = np.clip(dist_to_uturn_m, 0.0, MAX_UTURN_DIST_M).astype(np.float32)

    # 3. Compute ease_of_rerouting in [0, 1]
    branch_score = np.clip((shared_count.astype(np.float32) - 1.0) / 5.0, 0.0, 1.0)
    dist_score = np.exp(-dist_to_uturn_m / DIST_DECAY_SCALE_M).astype(np.float32)
    ease_of_rerouting = 0.55 * dist_score + 0.45 * branch_score

    # Structural constraint: bridges and tunnels do not allow mid-span turnarounds
    struct_mask = (is_bridge == 1) | (is_tunnel == 1)
    ease_of_rerouting = np.where(struct_mask, ease_of_rerouting * 0.75, ease_of_rerouting)
    ease_of_rerouting = np.clip(ease_of_rerouting, 0.0, 1.0).astype(np.float32)

    df["shared_node_segments_count"] = shared_count
    df["dist_to_uturn_m"] = np.round(dist_to_uturn_m, 2)
    df["ease_of_rerouting"] = np.round(ease_of_rerouting, 4)

    df.to_csv(MEGA_CSV_PATH, index=False)
    log.info(
        "  ✓ Updated %s (%d rows × %d cols, %.1f MB) in %.1fs",
        MEGA_CSV_PATH.name,
        len(df),
        len(df.columns),
        MEGA_CSV_PATH.stat().st_size / 1e6,
        time.time() - t0,
    )

    print("\n=== STEP 8 (TRUCK-VALID) EASE OF REROUTING SUMMARY ===")
    cols = ["shared_node_segments_count", "dist_to_uturn_m", "ease_of_rerouting"]
    print(df[cols].describe(percentiles=[0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95]).round(4).to_string())


if __name__ == "__main__":
    main()
