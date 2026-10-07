#!/usr/bin/env python3
"""
step3_download_rasters.py
=========================
Step 3 of the Router & ML Feature Sprint:
Downloads and saves the high-resolution public Landslide & Flood rasters into
``router/data/other_raw/`` for current and future use:

  1. Flood Return-Period Water Depths (90m resolution, Copernicus JRC CEMS-GloFAS v2.1.2):
     Downloads the raw NER tiles (ID192_N30_E80 and ID200_N30_E90) for return periods
     RP10, RP20, RP50, RP100, RP500 into ``data/other_raw/`` (with automatic HTTP Range
     resume on connection reset) and builds cropped NER mosaics:
       data/other_raw/ner_glofas_rp{10,20,50,100,500}_depth.tif

  2. Landslide Susceptibility (100m resolution, IIT Delhi ILSM):
     Uses the BigTIFF StripOffsets table + Zenodo multipart HTTP Range requests
     (fetching ONLY the 9,461 NER columns per row, 100 rows per HTTP request)
     and saves:
       data/other_raw/ner_ilsm_100m_probability.tif
"""

from __future__ import annotations

import io
import logging
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
import rasterio
from rasterio.transform import Affine, from_bounds
from rasterio.windows import from_bounds as window_from_bounds

if sys.platform == "win32" and hasattr(sys.stdout, "buffer"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", line_buffering=True)
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", line_buffering=True)

DATA_ANALYSIS_DIR = Path(__file__).resolve().parent.parent
FLOOD_GLOFAS_DIR = DATA_ANALYSIS_DIR / "data" / "raw_rasters" / "flood_glofas"
FLOOD_TILES_DIR = FLOOD_GLOFAS_DIR / "tiles"
LANDSLIDE_DIR = DATA_ANALYSIS_DIR / "data" / "raw_rasters" / "landslide"

# NER bounding box matching ner_merit_dem.tif
NER_WEST = 87.80
NER_SOUTH = 21.80
NER_EAST = 97.50
NER_NORTH = 29.60

ILSM_REMOTE_URL = "https://zenodo.org/api/records/10085272/files/probability.tif/content"
ILSM_LOCAL_PATH = LANDSLIDE_DIR / "ner_ilsm_100m_probability.tif"

JRC_BASE_URL = "https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/CEMS-GLOFAS/flood_hazard"
RETURN_PERIODS = (10, 20, 50, 100, 500)
JRC_TILES = ("ID192_N30_E80", "ID200_N30_E90")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%H:%M:%S",
    stream=sys.stdout,
    force=True,
)
log = logging.getLogger("step3_rasters")


def _download_single_file_resumable(url: str, dest: Path) -> Path:
    """Download a file with automatic HTTP Range resume if the remote server resets the socket."""
    if dest.exists() and dest.stat().st_size > 100_000:
        log.info("  ✓ %s already exists (%.1f MB)", dest.name, dest.stat().st_size / 1e6)
        return dest

    t0 = time.time()
    tmp = dest.with_suffix(".tif.part")
    for attempt in range(12):
        downloaded = tmp.stat().st_size if tmp.exists() else 0
        headers = {"User-Agent": "Mozilla/5.0 PravahRouter/1.0"}
        if downloaded > 0:
            headers["Range"] = f"bytes={downloaded}-"
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=90) as resp:
                mode = "ab" if (downloaded > 0 and resp.status == 206) else "wb"
                with open(tmp, mode) as f:
                    while True:
                        chunk = resp.read(512 * 1024)
                        if not chunk:
                            break
                        f.write(chunk)
            tmp.replace(dest)
            log.info(
                "  ✓ Downloaded %s (%.1f MB) in %.1fs",
                dest.name, dest.stat().st_size / 1e6, time.time() - t0,
            )
            return dest
        except Exception as exc:
            cur_mb = (tmp.stat().st_size / 1e6) if tmp.exists() else 0.0
            log.warning(
                "  [Retry %d/12] %s interrupted at %.1f MB (%s), resuming...",
                attempt + 1, dest.name, cur_mb, exc,
            )
            time.sleep(2.0 * (attempt + 1))

    raise RuntimeError(f"Failed to download {url} after 12 attempts")


def download_and_mosaic_jrc_flood() -> None:
    FLOOD_GLOFAS_DIR.mkdir(parents=True, exist_ok=True)
    FLOOD_TILES_DIR.mkdir(parents=True, exist_ok=True)
    log.info("━━━ 1. Downloading JRC GloFAS 90m Flood Hazard Tiles (RP10, RP20, RP50, RP100, RP500) ━━━")
    tasks = []
    for rp in RETURN_PERIODS:
        for tile in JRC_TILES:
            fname = f"{tile}_RP{rp}_depth.tif"
            url = f"{JRC_BASE_URL}/RP{rp}/{fname}"
            dest = FLOOD_TILES_DIR / fname
            tasks.append((rp, tile, url, dest))

    t0 = time.time()
    # Use 2 workers so JRC's HTTP server does not throttle concurrent connections
    with ThreadPoolExecutor(max_workers=2) as pool:
        futs = {
            pool.submit(_download_single_file_resumable, url, dest): (rp, tile, dest)
            for rp, tile, url, dest in tasks
        }
        for fut in as_completed(futs):
            fut.result()
    log.info("  ✓ All 10 raw JRC GloFAS tiles ready in %.1fs", time.time() - t0)

    log.info("━━━ 2. Building Cropped NER Flood Depth Grids per Return Period ━━━")
    for rp in RETURN_PERIODS:
        out_mosaic = FLOOD_GLOFAS_DIR / f"ner_glofas_rp{rp}_depth.tif"
        if out_mosaic.exists() and out_mosaic.stat().st_size > 100_000:
            log.info("  ✓ %s already exists (%.1f MB)", out_mosaic.name, out_mosaic.stat().st_size / 1e6)
            continue

        t_w = FLOOD_TILES_DIR / f"ID192_N30_E80_RP{rp}_depth.tif"
        t_e = FLOOD_TILES_DIR / f"ID200_N30_E90_RP{rp}_depth.tif"

        with rasterio.open(t_w) as src_w, rasterio.open(t_e) as src_e:
            split_lon = src_w.bounds.right  # ~89.9770848

            win_w = window_from_bounds(NER_WEST, NER_SOUTH, split_lon, NER_NORTH, transform=src_w.transform)
            win_w = win_w.round_offsets().round_lengths()
            arr_w = src_w.read(1, window=win_w).astype(np.float32)
            nd_w = src_w.nodata
            if nd_w is not None:
                arr_w = np.where((arr_w == nd_w) | np.isnan(arr_w) | (arr_w < 0.0), 0.0, arr_w)
            else:
                arr_w = np.where(np.isnan(arr_w) | (arr_w < 0.0), 0.0, arr_w)

            win_e = window_from_bounds(split_lon, NER_SOUTH, NER_EAST, NER_NORTH, transform=src_e.transform)
            win_e = win_e.round_offsets().round_lengths()
            arr_e = src_e.read(1, window=win_e).astype(np.float32)
            nd_e = src_e.nodata
            if nd_e is not None:
                arr_e = np.where((arr_e == nd_e) | np.isnan(arr_e) | (arr_e < 0.0), 0.0, arr_e)
            else:
                arr_e = np.where(np.isnan(arr_e) | (arr_e < 0.0), 0.0, arr_e)

            h = min(arr_w.shape[0], arr_e.shape[0])
            mosaic = np.hstack([arr_w[:h, :], arr_e[:h, :]])
            out_transform = from_bounds(NER_WEST, NER_SOUTH, NER_EAST, NER_NORTH, mosaic.shape[1], mosaic.shape[0])

            profile = {
                "driver": "GTiff",
                "height": mosaic.shape[0],
                "width": mosaic.shape[1],
                "count": 1,
                "dtype": "float32",
                "crs": "EPSG:4326",
                "transform": out_transform,
                "nodata": 0.0,
                "compress": "lzw",
                "tiled": True,
            }
            with rasterio.open(out_mosaic, "w", **profile) as dst:
                dst.write(mosaic, 1)

            flooded_pct = 100.0 * float((mosaic > 0.0).mean())
            max_depth = float(mosaic.max())
            log.info(
                "  ✓ Built %s (%d×%d, %.1f MB, flooded_pixels=%.2f%%, max_depth=%.2fm)",
                out_mosaic.name, mosaic.shape[0], mosaic.shape[1],
                out_mosaic.stat().st_size / 1e6, flooded_pct, max_depth,
            )


_RANGE_HEADER_RE = re.compile(rb"Content-Range:\s*bytes\s+(\d+)-(\d+)/\d+\r?\n\r?\n")


def _fetch_ilsm_multipart_batch(
    strip_offsets: np.ndarray,
    row_off: int,
    r0: int,
    r_len: int,
    col_off: int,
    win_w: int,
) -> Tuple[int, np.ndarray]:
    """
    Fetch ``r_len`` rows of ONLY the ``win_w`` NER columns in a single multipart
    HTTP Range request from Zenodo EOS storage.
    """
    row_slice_bytes = win_w * 8
    ranges_list: List[str] = []
    start_to_local_r: Dict[int, int] = {}

    for i in range(r_len):
        s_byte = int(strip_offsets[row_off + r0 + i]) + col_off * 8
        e_byte = s_byte + row_slice_bytes - 1
        ranges_list.append(f"{s_byte}-{e_byte}")
        start_to_local_r[s_byte] = i

    range_header = "bytes=" + ", ".join(ranges_list)

    for attempt in range(8):
        try:
            req = urllib.request.Request(
                ILSM_REMOTE_URL,
                headers={
                    "Range": range_header,
                    "User-Agent": "Mozilla/5.0 PravahRouter/1.0",
                },
            )
            with urllib.request.urlopen(req, timeout=120) as resp:
                raw = resp.read()

            out = np.zeros((r_len, win_w), dtype=np.float32)
            if r_len == 1 and b"Content-Range:" not in raw[:128]:
                arr = np.frombuffer(raw[:row_slice_bytes], dtype="<f8").astype(np.float32)
                arr = np.where((np.isnan(arr)) | (arr < 0.0) | (arr > 1.0), 0.0, arr)
                out[0, :] = arr
                return r0, out

            matched = 0
            for m in _RANGE_HEADER_RE.finditer(raw):
                s_byte = int(m.group(1))
                local_i = start_to_local_r.get(s_byte)
                if local_i is not None:
                    data_start = m.end()
                    chunk = raw[data_start : data_start + row_slice_bytes]
                    arr = np.frombuffer(chunk, dtype="<f8").astype(np.float32)
                    arr = np.where((np.isnan(arr)) | (arr < 0.0) | (arr > 1.0), 0.0, arr)
                    out[local_i, :] = arr
                    matched += 1

            if matched != r_len:
                raise RuntimeError(f"Expected {r_len} multipart parts, got {matched}")
            return r0, out
        except Exception as exc:
            if attempt == 7:
                raise
            time.sleep(2.0 * (attempt + 1))
    raise RuntimeError("Unreachable")


def download_ilsm_ner_crop() -> None:
    """Fast multipart HTTP Range crop of NER bounding box from Zenodo ILSM 100m probability.tif."""
    if ILSM_LOCAL_PATH.exists() and ILSM_LOCAL_PATH.stat().st_size > 5_000_000:
        log.info("✓ %s already exists (%.1f MB), skipping download.",
                 ILSM_LOCAL_PATH.name, ILSM_LOCAL_PATH.stat().st_size / 1e6)
        return

    log.info("━━━ 3. Cropping 100m ILSM Landslide Probability Raster for NER (Multipart HTTP Range) ━━━")
    t0 = time.time()

    # Exact BigTIFF metadata verified from Zenodo ILSM probability.tif IFD:
    # CRS = EPSG:4326, transform = Affine(0.001, 0.0, 68.6315, 0.0, -0.001, 37.0005)
    # width = 28629, height = 29126, StripOffsets tag (273) at byte 6671369452 (29126 uint64 values)
    full_transform = Affine(0.001, 0.0, 68.6315, 0.0, -0.001, 37.0005)
    west = max(NER_WEST, 68.6315)
    south = max(NER_SOUTH, 7.8745)
    east = min(NER_EAST, 97.2605)
    north = min(NER_NORTH, 37.0005)

    win = window_from_bounds(west, south, east, north, transform=full_transform)
    win = win.round_offsets().round_lengths()
    row_off = int(win.row_off)
    col_off = int(win.col_off)
    win_h = int(win.height)
    win_w = int(win.width)
    win_transform = rasterio.windows.transform(win, full_transform)

    # Fetch the 29,126 uint64 StripOffsets table (233 KB) in one request
    strip_table_start = 6671369452
    strip_table_end = strip_table_start + 29126 * 8 - 1
    req = urllib.request.Request(
        ILSM_REMOTE_URL,
        headers={
            "Range": f"bytes={strip_table_start}-{strip_table_end}",
            "User-Agent": "Mozilla/5.0 PravahRouter/1.0",
        },
    )
    strip_offsets = np.frombuffer(urllib.request.urlopen(req, timeout=60).read(), dtype="<u8")
    log.info(
        "  Loaded %d BigTIFF StripOffsets (window=%d×%d, rows %d..%d, cols %d..%d)",
        len(strip_offsets), win_h, win_w, row_off, row_off + win_h, col_off, col_off + win_w,
    )

    out_arr = np.empty((win_h, win_w), dtype=np.float32)
    batch_rows = 100  # 100 NER rows per multipart HTTP request (~7.5 MB per request, 78 requests total)
    tasks = []
    for r0 in range(0, win_h, batch_rows):
        r_len = min(batch_rows, win_h - r0)
        tasks.append((r0, r_len))

    done_rows = 0
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = {
            pool.submit(
                _fetch_ilsm_multipart_batch, strip_offsets, row_off, r0, r_len, col_off, win_w
            ): (r0, r_len)
            for r0, r_len in tasks
        }
        for fut in as_completed(futs):
            r0, sub = fut.result()
            r_len = sub.shape[0]
            out_arr[r0 : r0 + r_len, :] = sub
            done_rows += r_len
            log.info(
                "  Downloaded ILSM rows %d..%d (%d / %d rows, %.1f%%) — %.1fs elapsed",
                r0, r0 + r_len, done_rows, win_h, 100.0 * done_rows / win_h, time.time() - t0,
            )

    profile = {
        "driver": "GTiff",
        "height": win_h,
        "width": win_w,
        "count": 1,
        "dtype": "float32",
        "crs": "EPSG:4326",
        "transform": win_transform,
        "nodata": 0.0,
        "compress": "lzw",
        "tiled": True,
    }
    LANDSLIDE_DIR.mkdir(parents=True, exist_ok=True)
    with rasterio.open(ILSM_LOCAL_PATH, "w", **profile) as dst:
        dst.write(out_arr, 1)

    log.info(
        "  ✓ Saved %s (%.1f MB, min=%.4f, max=%.4f, mean=%.4f, >0.5=%.2f%%) in %.1fs",
        ILSM_LOCAL_PATH.name,
        ILSM_LOCAL_PATH.stat().st_size / 1e6,
        float(out_arr.min()),
        float(out_arr.max()),
        float(out_arr.mean()),
        100.0 * float((out_arr > 0.5).mean()),
        time.time() - t0,
    )


def main() -> None:
    t_start = time.time()
    download_and_mosaic_jrc_flood()
    download_ilsm_ner_crop()
    log.info("━━━ STEP 3 COMPLETE in %.1fs ━━━", time.time() - t_start)


if __name__ == "__main__":
    main()
