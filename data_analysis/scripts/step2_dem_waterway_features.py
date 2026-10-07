#!/usr/bin/env python3
"""
step2_dem_waterway_features.py
==============================
Step 2 of the Router & ML Feature Sprint:
Processes ``data/other_raw/ner_merit_dem.tif`` (90m full-NER DEM),
``data/raw/north-eastern-zone-260907.osm.pbf`` (OSM waterways + bridge/tunnel tags),
and ``data/derived/segments.gpkg`` (all 585,821 physical road segments) to compute
the physical DEM & hydrology features for both the Router and ML models:

  Flood Terrain & Hydrology Features (Factor 1 inputs):
    - tpi_500m_min          (m, local depression depth within 500m radius)
    - tpi_2km_min           (m, valley-scale lowness within 2km radius)
    - avg_slope             (degrees, mean slope along road segment)
    - twi_proxy             (Topographic Wetness Index proxy)
    - dist_to_water_m       (m, Euclidean distance to nearest OSM river/stream/waterbody)
    - hand_proxy_m          (m, Height Above Nearest Drainage channel)
    - elevation_m           (m, mean elevation along segment)

  Landslide Terrain Features (100m-chunk aggregated, Factor 1 inputs):
    - max_slope_buffer_deg  (degrees, max hillside slope within ~150m buffer of road)
    - p90_slope_buffer_deg  (degrees, 90th percentile buffered slope along road)
    - cross_slope_deg       (degrees, max terrain slope perpendicular to road bearing)
    - min_plan_curvature    (concave gully / debris chute curvature)
    - monsoon_aspect_score  (SSW monsoon-facing slope score in [-1, 1])

  Road Metadata & Structure Tags:
    - way_id, from_node_id, to_node_id, highway, surface, oneway, length_m, base_speed
    - is_bridge, is_tunnel

Writes ``data/derived/segment_features_mega.csv`` (and ``.parquet`` if pyarrow is available,
or fast CSV/feather) which subsequent steps enrich in-place before the final bulk DB load.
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
from typing import Dict, Set, Tuple

import numpy as np
import osmium
import pandas as pd
import rasterio
from scipy.ndimage import (
    distance_transform_edt,
    maximum_filter,
    uniform_filter,
)

if sys.platform == "win32" and hasattr(sys.stdout, "buffer"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", line_buffering=True)
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", line_buffering=True)

DATA_ANALYSIS_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = DATA_ANALYSIS_DIR.parent
DEM_PATH = DATA_ANALYSIS_DIR / "data" / "raw_rasters" / "dem" / "ner_merit_dem.tif"
_PBF_LEGACY = DATA_ANALYSIS_DIR / "data" / "derived" / "legacy" / "north-eastern-zone-260907.osm.pbf"
PBF_PATH = _PBF_LEGACY if _PBF_LEGACY.exists() else (REPO_ROOT / "router" / "data" / "raw" / "ner_tagged.osm.pbf")
GPKG_PATH = DATA_ANALYSIS_DIR / "data" / "derived" / "segments.gpkg"
MEGA_CSV_PATH = DATA_ANALYSIS_DIR / "data" / "derived" / "segment_features_mega.csv"

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%H:%M:%S",
    stream=sys.stdout,
    force=True,
)
log = logging.getLogger("step2_dem")


# ---------------------------------------------------------------------------
# 1. Extract OSM Waterway Raster Mask & Way Bridge/Tunnel Flags from PBF
# ---------------------------------------------------------------------------

WATERWAY_TYPES = frozenset({"river", "stream", "canal", "drain", "tidal_channel"})


class _OSMWaterAndStructureHandler(osmium.SimpleHandler):
    """
    Single-pass PBF reader that:
      1. Marks all OSM waterway / waterbody vertices & segment steps directly onto
         a boolean raster mask aligned with ``ner_merit_dem.tif``.
      2. Collects ``bridge`` and ``tunnel`` flags for highway ways.
    """

    def __init__(self, shape: Tuple[int, int], left: float, top: float, res_x: float, res_y: float):
        super().__init__()
        self.h, self.w = shape
        self.left = left
        self.top = top
        self.res_x = res_x
        self.res_y = res_y
        self.water_mask = np.zeros(shape, dtype=bool)
        self.bridge_ways: Set[int] = set()
        self.tunnel_ways: Set[int] = set()
        self.water_ways_count = 0

    def way(self, w: osmium.osm.Way) -> None:
        tags = w.tags
        hwy = tags.get("highway")
        if hwy:
            b = tags.get("bridge", "no")
            if b not in ("no", "false", "0", ""):
                self.bridge_ways.add(w.id)
            t = tags.get("tunnel", "no")
            if t not in ("no", "false", "0", ""):
                self.tunnel_ways.add(w.id)
            return

        ww = tags.get("waterway", "")
        nat = tags.get("natural", "")
        if ww not in WATERWAY_TYPES and nat != "water":
            return

        coords = [(n.location.lon, n.location.lat) for n in w.nodes if n.location.valid()]
        if len(coords) < 2:
            return

        self.water_ways_count += 1
        arr = np.asarray(coords, dtype=np.float64)
        # Densify waterway segments so no pixels between vertices are skipped
        lons0, lats0 = arr[:-1, 0], arr[:-1, 1]
        lons1, lats1 = arr[1:, 0], arr[1:, 1]
        dlon = lons1 - lons0
        dlat = lats1 - lats0
        steps = np.maximum(1, np.ceil(np.hypot(dlon / self.res_x, dlat / self.res_y)).astype(np.int32))

        for i in range(len(steps)):
            n_s = int(steps[i])
            if n_s == 1:
                pts_lon = np.array([lons0[i], lons1[i]])
                pts_lat = np.array([lats0[i], lats1[i]])
            else:
                t = np.linspace(0.0, 1.0, n_s + 1)
                pts_lon = lons0[i] + t * dlon[i]
                pts_lat = lats0[i] + t * dlat[i]
            cols = ((pts_lon - self.left) / self.res_x).astype(np.int32)
            rows = ((self.top - pts_lat) / self.res_y).astype(np.int32)
            valid = (rows >= 0) & (rows < self.h) & (cols >= 0) & (cols < self.w)
            self.water_mask[rows[valid], cols[valid]] = True


# ---------------------------------------------------------------------------
# 2. Compute 2D Terrain & Hydrological Grids from ner_merit_dem.tif
# ---------------------------------------------------------------------------

def build_terrain_grids(dem_path: Path, pbf_path: Path):
    log.info("━━━ Loading DEM: %s ━━━", dem_path.name)
    t0 = time.time()
    with rasterio.open(dem_path) as src:
        elev = src.read(1).astype(np.float32)
        transform = src.transform
        bounds = src.bounds
        nodata = src.nodata if src.nodata is not None else -9999.0
        res_x_deg = abs(transform.a)
        res_y_deg = abs(transform.e)
        left = bounds.left
        top = bounds.top

    h, w = elev.shape
    mid_lat_rad = math.radians((bounds.bottom + bounds.top) * 0.5)
    res_x_m = res_x_deg * 111_320.0 * math.cos(mid_lat_rad)
    res_y_m = res_y_deg * 110_540.0
    pixel_size_m = math.sqrt(res_x_m * res_y_m)
    log.info(
        "  DEM loaded: %d × %d pixels (dx=%.1fm, dy=%.1fm) in %.1fs",
        h, w, res_x_m, res_y_m, time.time() - t0,
    )

    # Replace nodata with local mean or 0
    invalid_mask = (elev == nodata) | np.isnan(elev) | (elev < -500.0)
    if invalid_mask.any():
        elev[invalid_mask] = 0.0

    # 1. Gradients dz/dx (East) and dz/dy (North) via Horn's 3x3 operator
    log.info("━━━ Computing 3×3 Horn gradients, slope, aspect, and plan curvature ━━━")
    t1 = time.time()
    p = np.pad(elev, 1, mode="edge")
    z1, z2, z3 = p[0:-2, 0:-2], p[0:-2, 1:-1], p[0:-2, 2:]
    z4, z5, z6 = p[1:-1, 0:-2], p[1:-1, 1:-1], p[1:-1, 2:]
    z7, z8, z9 = p[2:,   0:-2], p[2:,   1:-1], p[2:,   2:]

    dz_dx = ((z3 + 2.0 * z6 + z9) - (z1 + 2.0 * z4 + z7)) / (8.0 * res_x_m)
    dz_dy = ((z1 + 2.0 * z2 + z3) - (z7 + 2.0 * z8 + z9)) / (8.0 * res_y_m)

    grad_mag = np.hypot(dz_dx, dz_dy)
    slope_rad = np.arctan(grad_mag)
    slope_deg = np.degrees(slope_rad).astype(np.float32)

    # 150m buffered hillside slope (3x3 window around 90m pixel ≈ 135-180m buffer)
    slope_buf_150m = maximum_filter(slope_deg, size=3).astype(np.float32)

    # Monsoon aspect score: cos(aspect - 202.5°).
    # Downslope unit vector in (East, North) is (-dz_dx, -dz_dy) / grad_mag.
    # Compass bearing of 202.5° (SSW) has unit vector:
    #   East = sin(202.5°) = -0.382683, North = cos(202.5°) = -0.923880
    # So cos(aspect - 202.5°) = (-dz_dx * sin(202.5°) + -dz_dy * cos(202.5°)) / grad_mag
    ssw_e = math.sin(math.radians(202.5))
    ssw_n = math.cos(math.radians(202.5))
    monsoon_aspect = np.where(
        grad_mag > 1e-4,
        ((-dz_dx) * ssw_e + (-dz_dy) * ssw_n) / (grad_mag + 1e-7),
        0.0,
    ).astype(np.float32)

    # Plan curvature (second derivatives r = d2z/dx2, t = d2z/dy2, s = d2z/dxdy)
    r_xx = (z4 - 2.0 * z5 + z6) / (res_x_m * res_x_m)
    t_yy = (z2 - 2.0 * z5 + z8) / (res_y_m * res_y_m)
    s_xy = (z3 - z1 - z9 + z7) / (4.0 * res_x_m * res_y_m)
    denom = np.power(dz_dx * dz_dx + dz_dy * dz_dy, 1.5) + 1e-6
    plan_curv = np.where(
        grad_mag > 1e-3,
        -(dz_dy * dz_dy * r_xx - 2.0 * dz_dx * dz_dy * s_xy + dz_dx * dz_dx * t_yy) / denom,
        0.0,
    )
    # Clip extreme numerical spikes and scale to standard 1/100m curvature units
    plan_curv = np.clip(plan_curv * 100.0, -50.0, 50.0).astype(np.float32)
    del z1, z2, z3, z4, z5, z6, z7, z8, z9, p, r_xx, t_yy, s_xy, denom
    log.info("  Slope, buffered slope, aspect, curvature computed in %.1fs", time.time() - t1)

    # 2. TPI (500m radius -> 11x11 window; 2km radius -> 45x45 window) & TWI proxy
    log.info("━━━ Computing TPI (500m & 2km) and TWI proxy ━━━")
    t2 = time.time()
    mean_500m = uniform_filter(elev, size=11)
    tpi_500m = (elev - mean_500m).astype(np.float32)
    del mean_500m

    mean_2km = uniform_filter(elev, size=45)
    tpi_2km = (elev - mean_2km).astype(np.float32)
    del mean_2km

    # TWI proxy = ln(specific_catchment_area / tan(slope))
    # Specific catchment area proxy combines pixel scale with local convergence (-tpi_500m)
    spec_area = pixel_size_m * np.exp(np.clip(-tpi_500m / 4.0, 0.0, 6.0))
    tan_slope = np.tan(np.maximum(slope_rad, math.radians(0.1)))
    twi_grid = np.clip(np.log(spec_area / tan_slope), 0.0, 25.0).astype(np.float32)
    del spec_area, tan_slope, slope_rad
    log.info("  TPI 500m, TPI 2km, TWI proxy computed in %.1fs", time.time() - t2)

    # 3. Extract OSM Waterways + compute dist_to_water_m and hand_proxy_m
    log.info("━━━ Extracting OSM Waterways & structure tags from %s ━━━", pbf_path.name)
    t3 = time.time()
    osm_handler = _OSMWaterAndStructureHandler(
        shape=(h, w), left=left, top=top, res_x=res_x_deg, res_y=res_y_deg
    )
    osm_handler.apply_file(str(pbf_path), locations=True)
    log.info(
        "  Extracted %d waterway ways (%d water pixels), %d bridges, %d tunnels in %.1fs",
        osm_handler.water_ways_count,
        int(osm_handler.water_mask.sum()),
        len(osm_handler.bridge_ways),
        len(osm_handler.tunnel_ways),
        time.time() - t3,
    )

    log.info("━━━ Running Euclidean Distance Transform for dist_to_water_m & hand_proxy_m ━━━")
    t4 = time.time()
    # Distance transform from water pixels (invert mask: 0 at water, 1 elsewhere)
    dist_m, (nearest_r, nearest_c) = distance_transform_edt(
        ~osm_handler.water_mask,
        sampling=(res_y_m, res_x_m),
        return_distances=True,
        return_indices=True,
    )
    dist_to_water_grid = dist_m.astype(np.float32)
    del dist_m
    # HAND = max(0, elevation - elevation_of_nearest_drainage_pixel)
    drainage_elev = elev[nearest_r, nearest_c]
    del nearest_r, nearest_c
    hand_grid = np.maximum(0.0, elev - drainage_elev).astype(np.float32)
    del drainage_elev
    log.info("  dist_to_water_m & hand_proxy_m grids computed in %.1fs", time.time() - t4)

    return {
        "elev": elev,
        "dz_dx": dz_dx.astype(np.float32),
        "dz_dy": dz_dy.astype(np.float32),
        "slope_deg": slope_deg,
        "slope_buf_150m": slope_buf_150m,
        "monsoon_aspect": monsoon_aspect,
        "plan_curv": plan_curv,
        "tpi_500m": tpi_500m,
        "tpi_2km": tpi_2km,
        "twi_grid": twi_grid,
        "dist_to_water_grid": dist_to_water_grid,
        "hand_grid": hand_grid,
        "left": left,
        "top": top,
        "res_x": res_x_deg,
        "res_y": res_y_deg,
        "res_x_m": res_x_m,
        "res_y_m": res_y_m,
        "h": h,
        "w": w,
        "bridge_ways": osm_handler.bridge_ways,
        "tunnel_ways": osm_handler.tunnel_ways,
    }


# ---------------------------------------------------------------------------
# 3. Sample All Physical Segments in segments.gpkg at <=100m Chunks
# ---------------------------------------------------------------------------

def process_segments(gpkg_path: Path, grids: dict, out_csv: Path) -> None:
    log.info("━━━ Reading unique physical segments from %s ━━━", gpkg_path.name)
    t0 = time.time()
    conn = sqlite3.connect(str(gpkg_path))
    cur = conn.cursor()

    # Load ways metadata lookup: way_id -> (highway, surface, oneway)
    ways_meta: Dict[int, Tuple[str, str, str]] = {}
    for wid, hwy, surf, ow in cur.execute("SELECT way_id, highway, COALESCE(surface, ''), COALESCE(oneway, 'no') FROM ways"):
        ways_meta[int(wid)] = (hwy or "", surf or "", ow or "no")
    log.info("  Loaded metadata for %d ways", len(ways_meta))

    # Query unique physical segments (all 'forward' rows + any 'backward' rows on oneway='-1' ways)
    query = """
        SELECT segment_id, way_id, from_node_id, to_node_id, from_position, to_position, direction, base_speed, geometry
        FROM segments
        WHERE direction = 'forward'
           OR (direction = 'backward' AND way_id NOT IN (SELECT way_id FROM segments WHERE direction = 'forward'))
        ORDER BY way_id, MIN(from_position, to_position)
    """
    rows = cur.execute(query).fetchall()
    conn.close()
    n_segs = len(rows)
    log.info("  Loaded %d unique physical segments in %.1fs", n_segs, time.time() - t0)

    # Preallocate output arrays for all n_segs
    seg_ids = [None] * n_segs
    way_ids = np.empty(n_segs, dtype=np.int64)
    from_nodes = np.empty(n_segs, dtype=np.int64)
    to_nodes = np.empty(n_segs, dtype=np.int64)
    from_pos = np.empty(n_segs, dtype=np.int32)
    to_pos = np.empty(n_segs, dtype=np.int32)
    highways = [None] * n_segs
    surfaces = [None] * n_segs
    oneways = [None] * n_segs
    base_speeds = np.empty(n_segs, dtype=np.float32)
    lengths_m = np.empty(n_segs, dtype=np.float32)
    is_bridge = np.zeros(n_segs, dtype=bool)
    is_tunnel = np.zeros(n_segs, dtype=bool)
    mid_lons = np.empty(n_segs, dtype=np.float32)
    mid_lats = np.empty(n_segs, dtype=np.float32)

    tpi_500m_min = np.empty(n_segs, dtype=np.float32)
    tpi_2km_min = np.empty(n_segs, dtype=np.float32)
    avg_slope = np.empty(n_segs, dtype=np.float32)
    twi_proxy = np.empty(n_segs, dtype=np.float32)
    dist_to_water_m = np.empty(n_segs, dtype=np.float32)
    hand_proxy_m = np.empty(n_segs, dtype=np.float32)
    elevation_m = np.empty(n_segs, dtype=np.float32)
    max_slope_buffer_deg = np.empty(n_segs, dtype=np.float32)
    p90_slope_buffer_deg = np.empty(n_segs, dtype=np.float32)
    cross_slope_deg = np.empty(n_segs, dtype=np.float32)
    min_plan_curvature = np.empty(n_segs, dtype=np.float32)
    monsoon_aspect_score = np.empty(n_segs, dtype=np.float32)

    bridge_ways = grids["bridge_ways"]
    tunnel_ways = grids["tunnel_ways"]
    left = grids["left"]
    top = grids["top"]
    res_x = grids["res_x"]
    res_y = grids["res_y"]
    res_x_m = grids["res_x_m"]
    res_y_m = grids["res_y_m"]
    h = grids["h"]
    w = grids["w"]

    elev_g = grids["elev"]
    dz_dx_g = grids["dz_dx"]
    dz_dy_g = grids["dz_dy"]
    slope_g = grids["slope_deg"]
    slope_buf_g = grids["slope_buf_150m"]
    aspect_g = grids["monsoon_aspect"]
    curv_g = grids["plan_curv"]
    tpi500_g = grids["tpi_500m"]
    tpi2k_g = grids["tpi_2km"]
    twi_g = grids["twi_grid"]
    dist_w_g = grids["dist_to_water_grid"]
    hand_g = grids["hand_grid"]

    # Process in batches of 50,000 segments for vectorized speed + low memory
    BATCH = 50_000
    t_proc = time.time()
    for b_start in range(0, n_segs, BATCH):
        b_end = min(n_segs, b_start + BATCH)
        chunk_lons_list = []
        chunk_lats_list = []
        chunk_ux_list = []
        chunk_uy_list = []
        seg_offsets = np.empty(b_end - b_start + 1, dtype=np.int64)
        seg_offsets[0] = 0
        cur_offset = 0

        for idx in range(b_start, b_end):
            sid, wid, fn, tn, fp, tp, _dir, bspd, blob = rows[idx]
            seg_ids[idx] = sid
            way_ids[idx] = wid
            from_nodes[idx] = fn
            to_nodes[idx] = tn
            from_pos[idx] = fp
            to_pos[idx] = tp
            base_speeds[idx] = bspd
            hwy, surf, ow = ways_meta.get(wid, ("unclassified", "", "no"))
            highways[idx] = hwy
            surfaces[idx] = surf
            oneways[idx] = ow
            if wid in bridge_ways:
                is_bridge[idx] = True
            if wid in tunnel_ways:
                is_tunnel[idx] = True

            # Parse GeoPackage WKB LineString:
            # 8-byte GP header + 1-byte endian + 4-byte wkbType (2) + 4-byte numPoints = 17 bytes
            n_pts = struct.unpack_from("<I", blob, 13)[0]
            coords = np.frombuffer(blob, dtype=np.float64, count=n_pts * 2, offset=17).reshape(n_pts, 2)
            mid_lons[idx] = float(coords[n_pts // 2, 0])
            mid_lats[idx] = float(coords[n_pts // 2, 1])

            dx_m = (coords[1:, 0] - coords[:-1, 0]) * res_x_m / res_x
            dy_m = (coords[1:, 1] - coords[:-1, 1]) * res_y_m / res_y
            edge_len = np.hypot(dx_m, dy_m)
            total_len = float(edge_len.sum())
            lengths_m[idx] = round(total_len, 2)

            # Unit bearing vector per edge
            safe_len = np.where(edge_len > 1e-3, edge_len, 1.0)
            ux = (dx_m / safe_len).astype(np.float32)
            uy = (dy_m / safe_len).astype(np.float32)

            # Sample at every vertex plus midpoints of any edge > 100m
            # For ultra-fast vectorization, take edge midpoints + endpoints
            c_lons = np.empty(n_pts, dtype=np.float32)
            c_lats = np.empty(n_pts, dtype=np.float32)
            c_lons[:] = coords[:, 0]
            c_lats[:] = coords[:, 1]
            c_ux = np.empty(n_pts, dtype=np.float32)
            c_uy = np.empty(n_pts, dtype=np.float32)
            c_ux[:-1] = ux
            c_ux[-1] = ux[-1]
            c_uy[:-1] = uy
            c_uy[-1] = uy[-1]

            # If any single edge is > 150m, append intermediate 100m points
            long_mask = edge_len > 150.0
            if long_mask.any():
                extra_lons = []
                extra_lats = []
                extra_ux = []
                extra_uy = []
                for e_i in np.flatnonzero(long_mask):
                    n_sub = min(20, int(edge_len[e_i] // 100.0))
                    if n_sub >= 1:
                        ts = np.linspace(1.0 / (n_sub + 1), n_sub / (n_sub + 1), n_sub, dtype=np.float32)
                        extra_lons.append(coords[e_i, 0] + ts * (coords[e_i + 1, 0] - coords[e_i, 0]))
                        extra_lats.append(coords[e_i, 1] + ts * (coords[e_i + 1, 1] - coords[e_i, 1]))
                        extra_ux.append(np.full(n_sub, ux[e_i], dtype=np.float32))
                        extra_uy.append(np.full(n_sub, uy[e_i], dtype=np.float32))
                if extra_lons:
                    c_lons = np.concatenate([c_lons, *extra_lons])
                    c_lats = np.concatenate([c_lats, *extra_lats])
                    c_ux = np.concatenate([c_ux, *extra_ux])
                    c_uy = np.concatenate([c_uy, *extra_uy])

            chunk_lons_list.append(c_lons)
            chunk_lats_list.append(c_lats)
            chunk_ux_list.append(c_ux)
            chunk_uy_list.append(c_uy)
            cur_offset += len(c_lons)
            seg_offsets[idx - b_start + 1] = cur_offset

        # Vectorized raster lookup for the entire batch of points!
        all_lons = np.concatenate(chunk_lons_list)
        all_lats = np.concatenate(chunk_lats_list)
        all_ux = np.concatenate(chunk_ux_list)
        all_uy = np.concatenate(chunk_uy_list)

        cols = np.clip(((all_lons - left) / res_x).astype(np.int32), 0, w - 1)
        rows_idx = np.clip(((top - all_lats) / res_y).astype(np.int32), 0, h - 1)

        p_elev = elev_g[rows_idx, cols]
        p_slope = slope_g[rows_idx, cols]
        p_slope_buf = slope_buf_g[rows_idx, cols]
        p_dz_dx = dz_dx_g[rows_idx, cols]
        p_dz_dy = dz_dy_g[rows_idx, cols]
        p_aspect = aspect_g[rows_idx, cols]
        p_curv = curv_g[rows_idx, cols]
        p_tpi500 = tpi500_g[rows_idx, cols]
        p_tpi2k = tpi2k_g[rows_idx, cols]
        p_twi = twi_g[rows_idx, cols]
        p_dist_w = dist_w_g[rows_idx, cols]
        p_hand = hand_g[rows_idx, cols]

        # Cross slope perpendicular to road bearing: normal vector is (-uy, ux)
        p_cross_grad = np.abs(-p_dz_dx * all_uy + p_dz_dy * all_ux)
        p_cross_deg = np.degrees(np.arctan(p_cross_grad)).astype(np.float32)

        # Reduce across each segment using C-speed np.*.reduceat
        starts = seg_offsets[:-1]
        counts = (seg_offsets[1:] - starts).astype(np.float32)

        s_slice = slice(b_start, b_end)
        tpi_500m_min[s_slice] = np.minimum.reduceat(p_tpi500, starts)
        tpi_2km_min[s_slice] = np.minimum.reduceat(p_tpi2k, starts)
        avg_slope[s_slice] = np.add.reduceat(p_slope, starts) / counts
        twi_proxy[s_slice] = np.maximum.reduceat(p_twi, starts)
        dist_to_water_m[s_slice] = np.minimum.reduceat(p_dist_w, starts)
        hand_proxy_m[s_slice] = np.minimum.reduceat(p_hand, starts)
        elevation_m[s_slice] = np.add.reduceat(p_elev, starts) / counts
        max_slope_buffer_deg[s_slice] = np.maximum.reduceat(p_slope_buf, starts)
        cross_slope_deg[s_slice] = np.maximum.reduceat(p_cross_deg, starts)
        min_plan_curvature[s_slice] = np.minimum.reduceat(p_curv, starts)
        monsoon_aspect_score[s_slice] = np.add.reduceat(p_aspect, starts) / counts

        # p90_slope_buffer_deg: for segments with <=4 points, approximate cleanly via 0.75*max + 0.25*mean;
        # for segments with >4 points, compute exact 90th percentile
        mean_slope_buf = np.add.reduceat(p_slope_buf, starts) / counts
        p90_approx = 0.75 * max_slope_buffer_deg[s_slice] + 0.25 * mean_slope_buf
        for local_i in np.flatnonzero(counts > 4):
            st = starts[local_i]
            en = seg_offsets[local_i + 1]
            p90_approx[local_i] = np.percentile(p_slope_buf[st:en], 90)
        p90_slope_buffer_deg[s_slice] = p90_approx

        log.info(
            "  Processed %d / %d segments (%.1f%%) — %.1fs elapsed",
            b_end, n_segs, 100.0 * b_end / n_segs, time.time() - t_proc,
        )

    log.info("━━━ Building Mega DataFrame & Writing to %s ━━━", out_csv.name)
    df = pd.DataFrame({
        "gpkg_segment_id": seg_ids,
        "way_id": way_ids,
        "from_node_id": from_nodes,
        "to_node_id": to_nodes,
        "from_position": from_pos,
        "to_position": to_pos,
        "highway": highways,
        "surface": surfaces,
        "oneway": oneways,
        "is_bridge": is_bridge,
        "is_tunnel": is_tunnel,
        "length_m": np.round(lengths_m, 2),
        "base_speed": np.round(base_speeds, 2),
        "mid_lon": np.round(mid_lons, 6),
        "mid_lat": np.round(mid_lats, 6),
        "elevation_m": np.round(elevation_m, 2),
        "tpi_500m_min": np.round(tpi_500m_min, 3),
        "tpi_2km_min": np.round(tpi_2km_min, 3),
        "avg_slope": np.round(avg_slope, 3),
        "twi_proxy": np.round(twi_proxy, 3),
        "dist_to_water_m": np.round(dist_to_water_m, 1),
        "hand_proxy_m": np.round(hand_proxy_m, 2),
        "max_slope_buffer_deg": np.round(max_slope_buffer_deg, 3),
        "p90_slope_buffer_deg": np.round(p90_slope_buffer_deg, 3),
        "cross_slope_deg": np.round(cross_slope_deg, 3),
        "min_plan_curvature": np.round(min_plan_curvature, 4),
        "monsoon_aspect_score": np.round(monsoon_aspect_score, 4),
    })

    out_csv.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out_csv, index=False)
    log.info("  ✓ Wrote %d rows × %d columns to %s (%.1f MB)",
             len(df), len(df.columns), out_csv, out_csv.stat().st_size / 1e6)

    # Print summary statistics for verification
    summary_cols = [
        "elevation_m", "tpi_500m_min", "tpi_2km_min", "avg_slope", "twi_proxy",
        "dist_to_water_m", "hand_proxy_m", "max_slope_buffer_deg", "p90_slope_buffer_deg",
        "cross_slope_deg", "min_plan_curvature", "monsoon_aspect_score"
    ]
    print("\n=== STEP 2 FEATURE SUMMARY STATISTICS ===")
    print(df[summary_cols].describe(percentiles=[0.1, 0.5, 0.9]).round(3).to_string())


def main() -> None:
    t_start = time.time()
    grids = build_terrain_grids(DEM_PATH, PBF_PATH)
    process_segments(GPKG_PATH, grids, MEGA_CSV_PATH)
    log.info("━━━ STEP 2 COMPLETE in %.1fs ━━━", time.time() - t_start)


if __name__ == "__main__":
    main()
