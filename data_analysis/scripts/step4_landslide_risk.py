#!/usr/bin/env python3
"""
step4_landslide_risk.py
=======================
Step 4 of the Router & ML Feature Sprint:
Processes ``data/other_raw/ner_ilsm_100m_probability.tif`` (100m IIT Delhi ILSM)
together with ``data/other_raw/ner_merit_dem.tif`` and ``data/derived/segments.gpkg``
to compute segment-specific landslide susceptibility and risk for all 585,821 segments,
updating ``data/derived/segment_features_mega.csv`` in-place with:

  - gsi_susceptibility      (max 100m ILSM susceptibility within 150m buffer along segment, [0, 1])
  - landslide_susceptibility (alias/copy of road-adjusted susceptibility in [0, 1] for traceability)
  - dist_to_high_ls_m       (distance in meters to nearest pixel with ILSM >= 0.60)
  - high_risk_chunk_count   (count of 100m chunks with buffered slope > 25° AND ILSM > 0.40)
  - is_landslide_candidate  (Boolean gating flag for ML Model 2 & true-zero risk enforcement)
  - landslide_risk          (Factor 1 critical rainfall threshold -> Factor 2 annual exceedance in [0, 1])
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
from scipy.ndimage import distance_transform_edt, maximum_filter

if sys.platform == "win32" and hasattr(sys.stdout, "buffer"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", line_buffering=True)
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", line_buffering=True)

DATA_ANALYSIS_DIR = Path(__file__).resolve().parent.parent
ILSM_PATH = DATA_ANALYSIS_DIR / "data" / "raw_rasters" / "landslide" / "ner_ilsm_100m_probability.tif"
DEM_PATH = DATA_ANALYSIS_DIR / "data" / "raw_rasters" / "dem" / "ner_merit_dem.tif"
GPKG_PATH = DATA_ANALYSIS_DIR / "data" / "derived" / "segments.gpkg"
MEGA_CSV_PATH = DATA_ANALYSIS_DIR / "data" / "derived" / "segment_features_mega.csv"

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%H:%M:%S",
    stream=sys.stdout,
    force=True,
)
log = logging.getLogger("step4_landslide")


def load_ilsm_and_dem_slope_grids():
    log.info("━━━ 1. Loading 100m ILSM Landslide Raster: %s ━━━", ILSM_PATH.name)
    t0 = time.time()
    with rasterio.open(ILSM_PATH) as src:
        ilsm = src.read(1).astype(np.float32)
        ilsm = np.where(np.isnan(ilsm) | (ilsm < 0.0) | (ilsm > 1.0), 0.0, ilsm)
        ilsm_bounds = src.bounds
        ilsm_res_x = abs(src.transform.a)
        ilsm_res_y = abs(src.transform.e)
        ilsm_left = ilsm_bounds.left
        ilsm_top = ilsm_bounds.top
        ilsm_h, ilsm_w = ilsm.shape

    mid_lat_rad = math.radians((ilsm_bounds.bottom + ilsm_bounds.top) * 0.5)
    ilsm_dx_m = ilsm_res_x * 111_320.0 * math.cos(mid_lat_rad)
    ilsm_dy_m = ilsm_res_y * 110_540.0

    # 3x3 maximum filter (~150m buffer around 100m pixel)
    ilsm_buf_150m = maximum_filter(ilsm, size=3).astype(np.float32)

    # Distance in meters to nearest high-susceptibility zone (ILSM >= 0.60)
    log.info("  Computing Euclidean distance transform to high-susceptibility zones (ILSM >= 0.60)...")
    high_ls_mask = ilsm >= 0.60
    dist_high_ls_m = distance_transform_edt(
        ~high_ls_mask,
        sampling=(ilsm_dy_m, ilsm_dx_m),
    ).astype(np.float32)
    log.info(
        "  ILSM grids ready (%d×%d, high_ls_pixels=%d) in %.1fs",
        ilsm_h, ilsm_w, int(high_ls_mask.sum()), time.time() - t0,
    )

    # Also load 150m buffered slope from ner_merit_dem.tif to evaluate per-chunk (slope > 25° & ilsm > 0.40)
    log.info("━━━ 2. Computing 150m Buffered Slope Grid from %s ━━━", DEM_PATH.name)
    t1 = time.time()
    with rasterio.open(DEM_PATH) as dsrc:
        elev = dsrc.read(1).astype(np.float32)
        d_bounds = dsrc.bounds
        d_res_x = abs(dsrc.transform.a)
        d_res_y = abs(dsrc.transform.e)
        d_left = d_bounds.left
        d_top = d_bounds.top
        d_h, d_w = elev.shape
        nodata = dsrc.nodata if dsrc.nodata is not None else -9999.0

    invalid = (elev == nodata) | np.isnan(elev) | (elev < -500.0)
    if invalid.any():
        elev[invalid] = 0.0

    d_dx_m = d_res_x * 111_320.0 * math.cos(mid_lat_rad)
    d_dy_m = d_res_y * 110_540.0
    p = np.pad(elev, 1, mode="edge")
    dz_dx = ((p[0:-2, 2:] + 2.0 * p[1:-1, 2:] + p[2:, 2:]) -
             (p[0:-2, 0:-2] + 2.0 * p[1:-1, 0:-2] + p[2:, 0:-2])) / (8.0 * d_dx_m)
    dz_dy = ((p[0:-2, 0:-2] + 2.0 * p[0:-2, 1:-1] + p[0:-2, 2:]) -
             (p[2:, 0:-2] + 2.0 * p[2:, 1:-1] + p[2:, 2:])) / (8.0 * d_dy_m)
    del p, elev
    slope_deg = np.degrees(np.arctan(np.hypot(dz_dx, dz_dy))).astype(np.float32)
    del dz_dx, dz_dy
    slope_buf_150m = maximum_filter(slope_deg, size=3).astype(np.float32)
    del slope_deg
    log.info("  DEM 150m buffered slope grid ready in %.1fs", time.time() - t1)

    return {
        "ilsm_buf": ilsm_buf_150m,
        "dist_high_ls": dist_high_ls_m,
        "ilsm_left": ilsm_left,
        "ilsm_top": ilsm_top,
        "ilsm_res_x": ilsm_res_x,
        "ilsm_res_y": ilsm_res_y,
        "ilsm_h": ilsm_h,
        "ilsm_w": ilsm_w,
        "slope_buf": slope_buf_150m,
        "d_left": d_left,
        "d_top": d_top,
        "d_res_x": d_res_x,
        "d_res_y": d_res_y,
        "d_dx_m": d_dx_m,
        "d_dy_m": d_dy_m,
        "d_h": d_h,
        "d_w": d_w,
    }


def compute_segment_landslide_features(grids: dict) -> None:
    log.info("━━━ 3. Sampling 100m Chunks Across All Segments in %s ━━━", GPKG_PATH.name)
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

    gsi_susceptibility = np.empty(n_segs, dtype=np.float32)
    ilsm_mean = np.empty(n_segs, dtype=np.float32)
    dist_to_high_ls_m = np.empty(n_segs, dtype=np.float32)
    high_risk_chunk_count = np.empty(n_segs, dtype=np.int32)

    ilsm_buf = grids["ilsm_buf"]
    dist_high_ls = grids["dist_high_ls"]
    ilsm_left = grids["ilsm_left"]
    ilsm_top = grids["ilsm_top"]
    ilsm_res_x = grids["ilsm_res_x"]
    ilsm_res_y = grids["ilsm_res_y"]
    ilsm_h = grids["ilsm_h"]
    ilsm_w = grids["ilsm_w"]

    slope_buf = grids["slope_buf"]
    d_left = grids["d_left"]
    d_top = grids["d_top"]
    d_res_x = grids["d_res_x"]
    d_res_y = grids["d_res_y"]
    d_dx_m = grids["d_dx_m"]
    d_dy_m = grids["d_dy_m"]
    d_h = grids["d_h"]
    d_w = grids["d_w"]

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

            dx_m = (coords[1:, 0] - coords[:-1, 0]) * d_dx_m / d_res_x
            dy_m = (coords[1:, 1] - coords[:-1, 1]) * d_dy_m / d_res_y
            edge_len = np.hypot(dx_m, dy_m)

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

        # Lookup on 100m ILSM grid
        ic = np.clip(((all_lons - ilsm_left) / ilsm_res_x).astype(np.int32), 0, ilsm_w - 1)
        ir = np.clip(((ilsm_top - all_lats) / ilsm_res_y).astype(np.int32), 0, ilsm_h - 1)
        # Out-of-bounds east of 97.2605E gets 0
        in_ilsm = (all_lons >= ilsm_left) & (all_lons <= ilsm_left + ilsm_w * ilsm_res_x)
        p_ilsm = np.where(in_ilsm, ilsm_buf[ir, ic], 0.0)
        p_dist_ls = dist_high_ls[ir, ic]

        # Lookup on 90m DEM buffered slope grid
        dc = np.clip(((all_lons - d_left) / d_res_x).astype(np.int32), 0, d_w - 1)
        dr = np.clip(((d_top - all_lats) / d_res_y).astype(np.int32), 0, d_h - 1)
        p_sbuf = slope_buf[dr, dc]

        # High risk chunk indicator: slope_buf > 25° AND ilsm > 0.40
        p_high_chunk = ((p_sbuf > 25.0) & (p_ilsm > 0.40)).astype(np.int32)

        starts = seg_offsets[:-1]
        counts = (seg_offsets[1:] - starts).astype(np.float32)
        s_slice = slice(b_start, b_end)

        gsi_susceptibility[s_slice] = np.maximum.reduceat(p_ilsm, starts)
        ilsm_mean[s_slice] = np.add.reduceat(p_ilsm, starts) / counts
        dist_to_high_ls_m[s_slice] = np.minimum.reduceat(p_dist_ls, starts)
        high_risk_chunk_count[s_slice] = np.add.reduceat(p_high_chunk, starts)

        log.info(
            "  Sampled %d / %d segments (%.1f%%) — %.1fs elapsed",
            b_end, n_segs, 100.0 * b_end / n_segs, time.time() - t_proc,
        )

    log.info("━━━ 4. Computing Factor 1 (Threshold) & Factor 2 (landslide_risk) and Updating Mega CSV ━━━")
    df = pd.read_csv(MEGA_CSV_PATH)
    if len(df) != n_segs:
        raise RuntimeError(f"Row count mismatch: mega CSV has {len(df)}, segments has {n_segs}")

    df["gsi_susceptibility"] = np.round(gsi_susceptibility, 4)
    df["dist_to_high_ls_m"] = np.round(dist_to_high_ls_m, 1)
    df["high_risk_chunk_count"] = high_risk_chunk_count

    max_sbuf = df["max_slope_buffer_deg"].to_numpy(dtype=np.float32)
    p90_sbuf = df["p90_slope_buffer_deg"].to_numpy(dtype=np.float32)
    cross_s = df["cross_slope_deg"].to_numpy(dtype=np.float32)
    min_curv = df["min_plan_curvature"].to_numpy(dtype=np.float32)
    mon_asp = df["monsoon_aspect_score"].to_numpy(dtype=np.float32)
    is_tun = df["is_tunnel"].to_numpy(dtype=bool)

    # Candidate Gating Rule #0:
    # A flat road (< 5° buffered slope and low ILSM) cannot have a landslide.
    is_ls_cand = (max_sbuf >= 6.0) & ((gsi_susceptibility >= 0.10) | (max_sbuf >= 15.0))
    df["is_landslide_candidate"] = is_ls_cand

    # Factor 1: Road-Specific Physical Susceptibility & Critical Rainfall Threshold (mm/day)
    # Combines 100m ILSM (pinch-point max + mean) with road cut slope, cross-slope, and concave gully curvature
    s_geo = 0.65 * gsi_susceptibility + 0.35 * ilsm_mean
    # For far-eastern segments (>97.26°E where ILSM stops), fallback to physical slope susceptibility
    outside_ilsm = df["mid_lon"].to_numpy(dtype=np.float32) > 97.25
    s_geo = np.where(outside_ilsm, np.clip(max_sbuf / 40.0, 0.0, 1.0), s_geo)

    s_topo = np.clip((0.50 * max_sbuf + 0.30 * cross_s + 0.20 * p90_sbuf) / 30.0, 0.0, 1.5)
    gully_amp = np.clip(np.maximum(0.0, -min_curv) / 5.0, 0.0, 0.25)
    aspect_amp = 0.10 * np.maximum(0.0, mon_asp)

    road_ls_susc = np.where(
        is_ls_cand,
        np.clip(s_geo * s_topo * (1.0 + gully_amp + aspect_amp), 0.0, 1.0),
        0.0,
    ).astype(np.float32)
    df["landslide_susceptibility"] = np.round(road_ls_susc, 4)

    # Critical trigger threshold R_crit (mm/day):
    # Highly unstable cut slope (road_ls_susc = 1.0) fails at ~45 mm/day;
    # as road_ls_susc -> 0, R_crit -> infinity.
    r_crit_mm = np.where(road_ls_susc > 1e-4, 45.0 / np.power(road_ls_susc, 0.85), 1e9)

    # Factor 2: Annual frequency / probability that weather at this segment reaches R_crit
    # Accounts for SSW monsoon exposure and exposed chunk count along the segment
    clim_scale_mm = 85.0 * (1.0 + 0.15 * np.maximum(0.0, mon_asp))
    chunk_exposure_mult = 1.0 + 0.04 * np.minimum(high_risk_chunk_count, 10)
    annual_exceedance = (1.0 - np.exp(-clim_scale_mm / r_crit_mm)) * chunk_exposure_mult

    landslide_risk = np.where(
        is_ls_cand,
        (1.0 - 0.85 * is_tun.astype(np.float32)) * np.clip(annual_exceedance, 0.0, 1.0),
        0.0,
    ).astype(np.float32)
    df["landslide_risk"] = np.round(landslide_risk, 4)

    df.to_csv(MEGA_CSV_PATH, index=False)
    log.info(
        "  ✓ Updated %s (%d rows × %d cols, %.1f MB)",
        MEGA_CSV_PATH.name, len(df), len(df.columns), MEGA_CSV_PATH.stat().st_size / 1e6,
    )

    print("\n=== STEP 4 LANDSLIDE FEATURE SUMMARY STATISTICS ===")
    print(f"Landslide candidate segments (is_landslide_candidate = True): {int(is_ls_cand.sum()):,} / {n_segs:,} ({100.0 * is_ls_cand.mean():.2f}%)")
    print(f"Non-candidate segments (strictly landslide_risk = 0.0):       {int((~is_ls_cand).sum()):,} / {n_segs:,} ({100.0 * (~is_ls_cand).mean():.2f}%)")
    cols = ["gsi_susceptibility", "landslide_susceptibility", "dist_to_high_ls_m", "high_risk_chunk_count", "landslide_risk"]
    print("\n--- All 585,821 Segments ---")
    print(df[cols].describe(percentiles=[0.25, 0.5, 0.75, 0.9, 0.95]).round(4).to_string())
    print("\n--- Landslide Candidate Segments Only ---")
    print(df.loc[df["is_landslide_candidate"], cols].describe(percentiles=[0.25, 0.5, 0.75, 0.9, 0.95]).round(4).to_string())


def main() -> None:
    t_start = time.time()
    grids = load_ilsm_and_dem_slope_grids()
    compute_segment_landslide_features(grids)
    log.info("━━━ STEP 4 COMPLETE in %.1fs ━━━", time.time() - t_start)


if __name__ == "__main__":
    main()
