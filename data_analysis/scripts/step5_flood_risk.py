#!/usr/bin/env python3
"""
step5_flood_risk.py
===================
Step 5 of the Router & ML Feature Sprint:
Samples the 5 JRC GloFAS 90m Return-Period flood depth rasters
(``ner_glofas_rp{10,20,50,100,500}_depth.tif``) across all 585,821 physical road segments
and combines them with the Step 2 hydrology/DEM features to compute:

  - Factor 1 (Threshold): How much water (H_crit in meters) is needed for THIS specific
    segment to get flooded, accounting for embankment height (highway class), bridge deck
    clearance, Height Above Nearest Drainage (hand_proxy_m), local depression lowness
    (tpi_500m_min), Topographic Wetness Index (twi_proxy), distance to river (dist_to_water_m),
    and road slope drainage (avg_slope).
  - Factor 2 (Frequency): How often in a year water on that segment actually reaches H_crit,
    evaluated by finding the exact exceedance Return Period T_crit across the JRC GloFAS
    flood frequency curve (RP10, RP20, RP50, RP100, RP500) + local basin rainfall pooling.

Updates ``data/derived/segment_features_mega.csv`` in-place with:
  - glofas_rp10_depth_m, glofas_rp50_depth_m, glofas_rp100_depth_m
  - is_flood_candidate
  - flood_susceptibility  (in [0, 1])
  - flood_risk            (in [0, 1], strictly 0.0 where is_flood_candidate == False)
"""

from __future__ import annotations

import io
import logging
import math
import sqlite3
import struct
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
import rasterio
from scipy.ndimage import maximum_filter

if sys.platform == "win32" and hasattr(sys.stdout, "buffer"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", line_buffering=True)
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", line_buffering=True)

DATA_ANALYSIS_DIR = Path(__file__).resolve().parent.parent
FLOOD_GLOFAS_DIR = DATA_ANALYSIS_DIR / "data" / "raw_rasters" / "flood_glofas"
GPKG_PATH = DATA_ANALYSIS_DIR / "data" / "derived" / "segments.gpkg"
MEGA_CSV_PATH = DATA_ANALYSIS_DIR / "data" / "derived" / "segment_features_mega.csv"

RETURN_PERIODS = (10, 20, 50, 100, 500)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%H:%M:%S",
    stream=sys.stdout,
    force=True,
)
log = logging.getLogger("step5_flood")


def load_glofas_grids() -> dict:
    log.info("━━━ 1. Loading JRC GloFAS 90m Flood Depth Grids (RP10, RP20, RP50, RP100, RP500) ━━━")
    t0 = time.time()
    rp_grids = {}
    meta = {}
    for rp in RETURN_PERIODS:
        path = FLOOD_GLOFAS_DIR / f"ner_glofas_rp{rp}_depth.tif"
        with rasterio.open(path) as src:
            arr = src.read(1).astype(np.float32)
            arr = np.where(np.isnan(arr) | (arr < 0.0), 0.0, arr)
            # 3x3 maximum filter (~90m buffer) so roads bordering a river/floodplain pixel
            # capture the water surface elevation adjacent to the road embankment
            rp_grids[rp] = maximum_filter(arr, size=3).astype(np.float32)
            if not meta:
                bounds = src.bounds
                res_x = abs(src.transform.a)
                res_y = abs(src.transform.e)
                mid_lat_rad = math.radians((bounds.bottom + bounds.top) * 0.5)
                meta = {
                    "left": bounds.left,
                    "top": bounds.top,
                    "res_x": res_x,
                    "res_y": res_y,
                    "dx_m": res_x * 111_320.0 * math.cos(mid_lat_rad),
                    "dy_m": res_y * 110_540.0,
                    "h": arr.shape[0],
                    "w": arr.shape[1],
                }
        log.info("  Loaded & buffered RP%d (%d×%d)", rp, meta["h"], meta["w"])

    log.info("  All 5 Return-Period flood depth grids ready in %.1fs", time.time() - t0)
    meta["rp_grids"] = rp_grids
    return meta


def sample_segments_and_compute_flood_risk(meta: dict) -> None:
    log.info("━━━ 2. Sampling Return-Period Flood Depths Across All Segments in %s ━━━", GPKG_PATH.name)
    t0 = time.time()
    conn = sqlite3.connect(str(GPKG_PATH))
    cur = conn.cursor()
    query = """
        SELECT geometry
        FROM segments
        WHERE direction = 'forward'
           OR (direction = 'backward' AND way_id NOT IN (SELECT way_id FROM segments WHERE direction = 'forward'))
        ORDER BY way_id, MIN(from_position, to_position)
    """
    rows = cur.execute(query).fetchall()
    conn.close()
    n_segs = len(rows)
    log.info("  Loaded %d segment geometries in %.1fs", n_segs, time.time() - t0)

    rp_max_depth = {rp: np.empty(n_segs, dtype=np.float32) for rp in RETURN_PERIODS}

    left = meta["left"]
    top = meta["top"]
    res_x = meta["res_x"]
    res_y = meta["res_y"]
    dx_m = meta["dx_m"]
    dy_m = meta["dy_m"]
    h = meta["h"]
    w = meta["w"]
    rp_grids = meta["rp_grids"]

    BATCH = 50_000
    t_proc = time.time()
    for b_start in range(0, n_segs, BATCH):
        b_end = min(n_segs, b_start + BATCH)
        chunk_lons_list = []
        chunk_lats_list = []
        seg_offsets = np.empty(b_end - b_start + 1, dtype=np.int64)
        seg_offsets[0] = 0
        cur_offset = 0

        for idx in range(b_start, b_end):
            (blob,) = rows[idx]
            n_pts = struct.unpack_from("<I", blob, 13)[0]
            coords = np.frombuffer(blob, dtype=np.float64, count=n_pts * 2, offset=17).reshape(n_pts, 2)

            edge_dx = (coords[1:, 0] - coords[:-1, 0]) * dx_m / res_x
            edge_dy = (coords[1:, 1] - coords[:-1, 1]) * dy_m / res_y
            edge_len = np.hypot(edge_dx, edge_dy)

            c_lons = coords[:, 0].astype(np.float32)
            c_lats = coords[:, 1].astype(np.float32)

            long_mask = edge_len > 150.0
            if long_mask.any():
                extra_lons = []
                extra_lats = []
                for e_i in np.flatnonzero(long_mask):
                    n_sub = min(20, int(edge_len[e_i] // 100.0))
                    if n_sub >= 1:
                        ts = np.linspace(1.0 / (n_sub + 1), n_sub / (n_sub + 1), n_sub, dtype=np.float32)
                        extra_lons.append(coords[e_i, 0] + ts * (coords[e_i + 1, 0] - coords[e_i, 0]))
                        extra_lats.append(coords[e_i, 1] + ts * (coords[e_i + 1, 1] - coords[e_i, 1]))
                if extra_lons:
                    c_lons = np.concatenate([c_lons, *extra_lons])
                    c_lats = np.concatenate([c_lats, *extra_lats])

            chunk_lons_list.append(c_lons)
            chunk_lats_list.append(c_lats)
            cur_offset += len(c_lons)
            seg_offsets[idx - b_start + 1] = cur_offset

        all_lons = np.concatenate(chunk_lons_list)
        all_lats = np.concatenate(chunk_lats_list)
        cols = np.clip(((all_lons - left) / res_x).astype(np.int32), 0, w - 1)
        rows_idx = np.clip(((top - all_lats) / res_y).astype(np.int32), 0, h - 1)

        starts = seg_offsets[:-1]
        s_slice = slice(b_start, b_end)
        for rp in RETURN_PERIODS:
            p_d = rp_grids[rp][rows_idx, cols]
            rp_max_depth[rp][s_slice] = np.maximum.reduceat(p_d, starts)

        log.info(
            "  Sampled %d / %d segments (%.1f%%) — %.1fs elapsed",
            b_end, n_segs, 100.0 * b_end / n_segs, time.time() - t_proc,
        )

    # Enforce monotonic non-decreasing depths across return periods per segment
    d10 = rp_max_depth[10]
    d20 = np.maximum(d10, rp_max_depth[20])
    d50 = np.maximum(d20, rp_max_depth[50])
    d100 = np.maximum(d50, rp_max_depth[100])
    d500 = np.maximum(d100, rp_max_depth[500])

    log.info("━━━ 3. Computing Factor 1 (H_crit Threshold) & Factor 2 (Annual Exceedance Frequency = flood_risk) ━━━")
    df = pd.read_csv(MEGA_CSV_PATH)
    if len(df) != n_segs:
        raise RuntimeError(f"Row count mismatch: {len(df)} vs {n_segs}")

    avg_slope = df["avg_slope"].to_numpy(dtype=np.float32)
    hand_m = df["hand_proxy_m"].to_numpy(dtype=np.float32)
    dist_w_m = df["dist_to_water_m"].to_numpy(dtype=np.float32)
    tpi_500m = df["tpi_500m_min"].to_numpy(dtype=np.float32)
    tpi_2km = df["tpi_2km_min"].to_numpy(dtype=np.float32)
    twi = df["twi_proxy"].to_numpy(dtype=np.float32)
    is_bridge = df["is_bridge"].to_numpy(dtype=bool)
    hwy_series = df["highway"].fillna("unclassified").astype(str)

    # Candidate Gating Rule #0:
    # A road is a flood candidate iff it is either reached by the 500-year JRC flood
    # OR lies on gentle terrain (< 6° slope) near a drainage channel / in a water-pooling depression.
    is_flood_cand = (d500 > 0.05) | (
        (avg_slope < 6.0)
        & (
            ((hand_m < 12.0) & (dist_w_m < 1500.0))
            | ((tpi_500m < -1.0) & (twi > 9.5))
        )
    )

    # Factor 1: How much water height H_crit (m) is needed for THIS specific segment to get flooded?
    # 1a. Road structural embankment / bridge clearance height above surrounding ground:
    embank_map = {
        "motorway": 1.4, "motorway_link": 1.1,
        "trunk": 1.2,    "trunk_link": 0.9,
        "primary": 0.8,  "primary_link": 0.6,
        "secondary": 0.5, "secondary_link": 0.4,
        "tertiary": 0.3,  "tertiary_link": 0.25,
    }
    h_embank = hwy_series.map(embank_map).fillna(0.15).to_numpy(dtype=np.float32)
    h_struct = np.where(is_bridge, 3.5, h_embank)

    # 1b. Slope drainage multiplier: flat roads (slope ~ 0°) retain water (mult = 1.0);
    # sloped roads drain runoff away, requiring a much higher water influx to accumulate standing water.
    drain_mult = 1.0 + 0.25 * avg_slope

    # Critical water depth H_crit_river (m) needed in the JRC floodplain grid to submerge the road surface
    # (requires topping h_struct + 0.15m minimum standing water depth on carriageway)
    h_crit_river = (h_struct + 0.15) * drain_mult

    # Critical water equivalent H_crit_basin (m) needed for local stream / pluvial flash-flood accumulation:
    # Combines embankment clearance, vertical height above nearest stream (hand_m),
    # local depression depth (negative tpi_500m lowers the threshold!), and distance to stream.
    depression_bonus = np.clip(-tpi_500m * 0.15 - np.maximum(0.0, -tpi_2km) * 0.05, -0.4, 0.8)
    h_crit_basin = np.maximum(
        0.20,
        (h_struct + 0.35 * hand_m - depression_bonus) * drain_mult * (1.0 + dist_w_m / 2500.0),
    )

    # Inherent Flood Susceptibility in [0, 1] (directly reflects how little water is needed to flood the road)
    susc_river = np.where(d500 > 0.05, 1.0 / (1.0 + np.square(h_crit_river / 1.1)), 0.0)
    wetness_factor = np.clip((twi - 7.5) / 5.5, 0.0, 1.0)
    susc_basin = (1.0 / (1.0 + np.square(h_crit_basin / 1.2))) * wetness_factor
    flood_susceptibility = np.where(
        is_flood_cand,
        np.clip(np.maximum(susc_river, susc_basin), 0.0, 1.0),
        0.0,
    ).astype(np.float32)

    # Factor 2: How many times / what probability in a year does water on that segment reach H_crit?
    # 2a. Riverine exceedance frequency from JRC GloFAS Return Period curve (RP10, RP20, RP50, RP100, RP500):
    # Find the exact Return Period T_crit where D(T) == h_crit_river via log-linear Gumbel interpolation.
    ln10, ln20, ln50, ln100, ln500 = math.log(10.0), math.log(20.0), math.log(50.0), math.log(100.0), math.log(500.0)
    ln_t_crit = np.full(n_segs, 1e9, dtype=np.float32)

    # Case 1: Already floods at or below RP10 (d10 >= h_crit_river)
    m1 = d10 >= h_crit_river
    # Extrapolate below RP10 based on how much d10 exceeds h_crit_river (min T_crit = 1.25 yrs)
    ratio10 = np.where(m1, h_crit_river / np.maximum(d10, 0.01), 1.0)
    ln_t_crit = np.where(m1, np.maximum(math.log(1.25), ln10 * ratio10), ln_t_crit)

    # Case 2: Reaches H_crit between RP10 and RP20
    m2 = (~m1) & (d20 >= h_crit_river)
    frac2 = np.where(m2, (h_crit_river - d10) / np.maximum(d20 - d10, 1e-4), 0.0)
    ln_t_crit = np.where(m2, ln10 + frac2 * (ln20 - ln10), ln_t_crit)

    # Case 3: Reaches H_crit between RP20 and RP50
    m3 = (~m1) & (~m2) & (d50 >= h_crit_river)
    frac3 = np.where(m3, (h_crit_river - d20) / np.maximum(d50 - d20, 1e-4), 0.0)
    ln_t_crit = np.where(m3, ln20 + frac3 * (ln50 - ln20), ln_t_crit)

    # Case 4: Reaches H_crit between RP50 and RP100
    m4 = (~m1) & (~m2) & (~m3) & (d100 >= h_crit_river)
    frac4 = np.where(m4, (h_crit_river - d50) / np.maximum(d100 - d50, 1e-4), 0.0)
    ln_t_crit = np.where(m4, ln50 + frac4 * (ln100 - ln50), ln_t_crit)

    # Case 5: Reaches H_crit between RP100 and RP500
    m5 = (~m1) & (~m2) & (~m3) & (~m4) & (d500 >= h_crit_river)
    frac5 = np.where(m5, (h_crit_river - d100) / np.maximum(d500 - d100, 1e-4), 0.0)
    ln_t_crit = np.where(m5, ln100 + frac5 * (ln500 - ln100), ln_t_crit)

    # Annual exceedance rate lambda_river = 1 / T_crit (events/year)
    lambda_river = np.where(ln_t_crit < 100.0, np.exp(-ln_t_crit), 0.0)
    # Map annual frequency to [0, 1] risk score (so T=1.5yr -> ~0.93, T=10yr -> ~0.33, T=50yr -> ~0.08)
    risk_river = 1.0 - np.exp(-4.0 * lambda_river)

    # 2b. Basin / Pluvial Flash-Flood Annual Exceedance Frequency:
    # Critical daily rainfall R_crit_basin (mm/day) needed to fill H_crit_basin given TWI convergence:
    catchment_gain = np.exp(np.clip((twi - 9.0) * 0.35, -1.0, 2.0))
    r_crit_basin_mm = (h_crit_basin * 140.0) / catchment_gain
    # Annual probability in NER monsoon climate that daily/multi-day rainfall exceeds R_crit_basin:
    risk_basin = np.exp(-r_crit_basin_mm / 65.0) * wetness_factor * (1.0 - 0.85 * is_bridge.astype(np.float32))

    flood_risk = np.where(
        is_flood_cand,
        np.clip(np.maximum(risk_river, risk_basin), 0.0, 1.0),
        0.0,
    ).astype(np.float32)

    df["glofas_rp10_depth_m"] = np.round(d10, 2)
    df["glofas_rp50_depth_m"] = np.round(d50, 2)
    df["glofas_rp100_depth_m"] = np.round(d100, 2)
    df["is_flood_candidate"] = is_flood_cand
    df["flood_susceptibility"] = np.round(flood_susceptibility, 4)
    df["flood_risk"] = np.round(flood_risk, 4)

    df.to_csv(MEGA_CSV_PATH, index=False)
    log.info(
        "  ✓ Updated %s (%d rows × %d cols, %.1f MB)",
        MEGA_CSV_PATH.name, len(df), len(df.columns), MEGA_CSV_PATH.stat().st_size / 1e6,
    )

    print("\n=== STEP 5 FLOOD FEATURE SUMMARY STATISTICS ===")
    print(f"Flood candidate segments (is_flood_candidate = True):   {int(is_flood_cand.sum()):,} / {n_segs:,} ({100.0 * is_flood_cand.mean():.2f}%)")
    print(f"Non-candidate segments (strictly flood_risk = 0.0):     {int((~is_flood_cand).sum()):,} / {n_segs:,} ({100.0 * (~is_flood_cand).mean():.2f}%)")
    print(f"Segments reached by JRC RP100 river flood (d100 > 0m):  {int((d100 > 0).sum()):,} ({100.0 * (d100 > 0).mean():.2f}%)")
    cols = ["glofas_rp10_depth_m", "glofas_rp50_depth_m", "glofas_rp100_depth_m", "flood_susceptibility", "flood_risk"]
    print("\n--- All 585,821 Segments ---")
    print(df[cols].describe(percentiles=[0.25, 0.5, 0.75, 0.9, 0.95]).round(4).to_string())
    print("\n--- Flood Candidate Segments Only ---")
    print(df.loc[df["is_flood_candidate"], cols].describe(percentiles=[0.25, 0.5, 0.75, 0.9, 0.95]).round(4).to_string())


def main() -> None:
    t_start = time.time()
    meta = load_glofas_grids()
    sample_segments_and_compute_flood_risk(meta)
    log.info("━━━ STEP 5 COMPLETE in %.1fs ━━━", time.time() - t_start)


if __name__ == "__main__":
    main()
