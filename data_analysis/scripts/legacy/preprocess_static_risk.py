#!/usr/bin/env python3
"""
preprocess_static_risk.py
=========================
Step 0 of the NER router pipeline — compute base_terrain_risk ∈ [0, 1] for
every OSM highway way and write data/derived/risk_scores.csv.

Risk model
----------
  risk_score = w_slope * slope_score + w_landslide * landslide_score

  slope_score     — derived from DEM (SRTM 1-arc-sec tile n21_e092)
                    = min(mean_slope_degrees_along_way / SLOPE_SAT_DEG, 1.0)
  landslide_score — sampled from Global Landslide Susceptibility raster,
                    normalised to [0, 1]

Inputs
------
  data/raw/north-eastern-zone-260907.osm.pbf         (OSM road network, full NER)
  data/other_raw/n21_e092_1arc_v3.tif                (DEM, SRTM 30 m)
  data/other_raw/global-landslide-susceptibility-map-2-27-23.tif

Outputs
-------
  data/derived/risk_scores.csv          — way_id, risk_score   (consumed by inject_static_risk.py)
  data/derived/risk_scores_debug.csv    — full per-component breakdown (--debug only)
  data/derived/slope_stats.json         — raster coverage / slope stats (--debug only)

Debuggability features
----------------------
  --dry-run      process first N ways only (default 500), don't write final CSV
  --debug        write debug CSV + stats JSON + extra per-step logging
  --verbose      DEBUG-level logging (individual way sampling)
  --sample-n     sample points per way (default 10)
  --slope-weight / --landslide-weight   override model weights

Run
---
  python pipeline/preprocess_static_risk.py
  python pipeline/preprocess_static_risk.py --dry-run --debug --verbose
  python pipeline/preprocess_static_risk.py --sample-n 20 --slope-weight 0.5 --landslide-weight 0.5
"""

from __future__ import annotations

import argparse
import io
import json
import logging
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, Iterator, List, Optional, Tuple

import numpy as np
import osmium  # pip package: osmium (not pyosmium)
import pandas as pd
import rasterio
from rasterio.crs import CRS
from rasterio.transform import AffineTransformer
from shapely.geometry import LineString, Point

# ---------------------------------------------------------------------------
# Windows UTF-8 fix — cp1252 stdout can't encode ✓ ━ █ etc.
# Reconfigure stdout/stderr to UTF-8 before any logging happens.
# ---------------------------------------------------------------------------
if sys.stdout.encoding and sys.stdout.encoding.lower() not in ("utf-8", "utf8"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8",
                                  line_buffering=True)
if sys.stderr.encoding and sys.stderr.encoding.lower() not in ("utf-8", "utf8"):
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8",
                                  line_buffering=True)

# ---------------------------------------------------------------------------
# Repo-root detection — script is in pipeline/, root is one level up
# ---------------------------------------------------------------------------
DATA_ANALYSIS_DIR = Path(__file__).resolve().parent.parent.parent

DEFAULT_PBF = DATA_ANALYSIS_DIR / "data" / "derived" / "legacy" / "north-eastern-zone-260907.osm.pbf"
DEFAULT_DEM = DATA_ANALYSIS_DIR / "data" / "raw_rasters" / "legacy" / "n21_e092_1arc_v3.tif"
DEFAULT_LS  = DATA_ANALYSIS_DIR / "data" / "raw_rasters" / "legacy" / "global-landslide-susceptibility-map-2-27-23.tif"
DEFAULT_OUT = DATA_ANALYSIS_DIR / "data" / "derived" / "legacy" / "risk_scores.csv"
DEFAULT_DBG = DATA_ANALYSIS_DIR / "data" / "derived" / "legacy" / "risk_scores_debug.csv"
DEFAULT_STS = DATA_ANALYSIS_DIR / "data" / "derived" / "legacy" / "slope_stats.json"

# Slope saturates at 45° → score = 1.0  (any steeper road is equally maximally risky)
SLOPE_SAT_DEG = 45.0

# ---------------------------------------------------------------------------
# Logging — structured, timestamped, greppable
# ---------------------------------------------------------------------------

def setup_logging(verbose: bool) -> logging.Logger:
    level = logging.DEBUG if verbose else logging.INFO
    fmt = "%(asctime)s  %(levelname)-8s  %(name)s — %(message)s"
    datefmt = "%H:%M:%S"
    logging.basicConfig(level=level, format=fmt, datefmt=datefmt, stream=sys.stdout,
                        force=True)
    # Quiet down noisy third-party loggers
    for noisy in ("rasterio", "fiona", "pyproj", "shapely"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    return logging.getLogger("static_risk")


# ---------------------------------------------------------------------------
# Step 1 — OSM way extraction
# ---------------------------------------------------------------------------

# Highway values worth scoring.  Anything not in this set is skipped.
HIGHWAY_INCLUDE = frozenset({
    "motorway", "motorway_link",
    "trunk", "trunk_link",
    "primary", "primary_link",
    "secondary", "secondary_link",
    "tertiary", "tertiary_link",
    "unclassified", "residential",
    "service", "track", "road",
})


@dataclass
class RawWay:
    way_id: int
    highway: str
    coords: List[Tuple[float, float]]   # [(lon, lat), ...]


class _WayExtractor(osmium.SimpleHandler):
    """Single-pass extraction using osmium location cache (locations=True)."""

    def __init__(self, log: logging.Logger, limit: Optional[int]):
        super().__init__()
        self.log = log
        self.limit = limit
        self.ways: List[RawWay] = []
        self._skipped_no_highway = 0
        self._skipped_short = 0
        self._done = False

    def way(self, w: osmium.osm.Way) -> None:
        if self._done:
            return
        if self.limit is not None and len(self.ways) >= self.limit:
            self._done = True
            return

        hwy = w.tags.get("highway", "")
        if hwy not in HIGHWAY_INCLUDE:
            self._skipped_no_highway += 1
            return

        coords: List[Tuple[float, float]] = []
        for n in w.nodes:
            if n.location.valid():
                coords.append((n.location.lon, n.location.lat))

        if len(coords) < 2:
            self._skipped_short += 1
            return

        self.ways.append(RawWay(way_id=w.id, highway=hwy, coords=coords))


def extract_ways(pbf_path: Path, log: logging.Logger,
                 limit: Optional[int] = None) -> List[RawWay]:
    """
    Read *pbf_path* and return all highway ways with valid geometries.

    Parameters
    ----------
    limit : int | None
        Stop after *limit* qualifying ways (dry-run mode).
    """
    log.info("━━━ STEP 1: Extracting OSM highway ways ━━━")
    log.info("  PBF:   %s  (%.1f MB)", pbf_path.name, pbf_path.stat().st_size / 1e6)
    if limit:
        log.info("  Mode:  DRY-RUN — stopping after %d ways", limit)

    handler = _WayExtractor(log=log, limit=limit)
    t0 = time.time()
    # locations=True tells osmium to resolve node refs → lon/lat automatically
    handler.apply_file(str(pbf_path), locations=True)
    elapsed = time.time() - t0

    ways = handler.ways
    log.info("  ✓ %d highway ways extracted  (%.1f s)", len(ways), elapsed)
    log.debug("    skipped (non-highway tag): %d", handler._skipped_no_highway)
    log.debug("    skipped (<2 valid nodes):  %d", handler._skipped_short)

    # Highway type breakdown
    hwy_counts: Dict[str, int] = {}
    for w in ways:
        hwy_counts[w.highway] = hwy_counts.get(w.highway, 0) + 1
    for hwy, cnt in sorted(hwy_counts.items(), key=lambda x: -x[1]):
        log.debug("    %-20s %d", hwy, cnt)

    return ways


# ---------------------------------------------------------------------------
# Step 2 — Slope raster: load DEM, compute slope grid
# ---------------------------------------------------------------------------

@dataclass
class SlopeRaster:
    """Holds the precomputed slope (degrees) array and rasterio transform."""
    slope_deg: np.ndarray       # 2-D float32, degrees ∈ [0, ~90]
    transform: rasterio.Affine
    crs: CRS
    nodata: float
    bounds: rasterio.coords.BoundingBox
    # stats for debug output
    valid_min: float = 0.0
    valid_max: float = 0.0
    valid_mean: float = 0.0

    def sample(self, lon: float, lat: float) -> Optional[float]:
        """Return slope in degrees at (lon, lat), or None if outside bounds / nodata."""
        row, col = rasterio.transform.rowcol(self.transform, lon, lat)
        h, w = self.slope_deg.shape
        if row < 0 or row >= h or col < 0 or col >= w:
            return None
        val = float(self.slope_deg[row, col])
        if val == self.nodata or np.isnan(val):
            return None
        return val


def _compute_slope(elevation: np.ndarray,
                   res_x_m: float, res_y_m: float,
                   nodata: float) -> np.ndarray:
    """
    Compute slope in degrees from an elevation array.

    Uses a simple 3×3 Horn (1981) finite-difference gradient — same formula
    used by GDAL's gdaldem slope.  Edges are handled by mirroring.

    Parameters
    ----------
    elevation : 2-D float32 array
    res_x_m   : pixel width in metres (E-W)
    res_y_m   : pixel height in metres (N-S, positive value)
    nodata    : nodata sentinel value

    Returns
    -------
    slope_deg : 2-D float32 array, NaN where nodata
    """
    elev = elevation.astype(np.float32)
    elev[elev == nodata] = np.nan

    # Horn gradient — dz/dx and dz/dy via Sobel-like kernel
    # pad by 1 pixel (edge reflection)
    e = np.pad(elev, 1, mode="edge")

    dzdx = ((e[1:-1, 2:] - e[1:-1, :-2]) / (2.0 * res_x_m))
    dzdy = ((e[2:, 1:-1] - e[:-2, 1:-1]) / (2.0 * res_y_m))

    slope_rad = np.arctan(np.sqrt(dzdx ** 2 + dzdy ** 2))
    slope_deg = np.degrees(slope_rad)
    return slope_deg.astype(np.float32)


def load_slope_raster(dem_path: Path, log: logging.Logger) -> SlopeRaster:
    """Open the DEM GeoTIFF, compute slope, return a SlopeRaster."""
    log.info("━━━ STEP 2: Loading DEM and computing slope ━━━")
    log.info("  DEM: %s  (%.1f MB)", dem_path.name, dem_path.stat().st_size / 1e6)

    with rasterio.open(dem_path) as src:
        log.debug("  CRS:       %s", src.crs)
        log.debug("  Size:      %d × %d px", src.width, src.height)
        log.debug("  Bounds:    %s", src.bounds)
        log.debug("  Nodata:    %s", src.nodata)

        elevation = src.read(1)   # band 1 = elevation metres
        transform = src.transform
        crs = src.crs
        bounds = src.bounds
        nodata = float(src.nodata) if src.nodata is not None else -32768.0

        # Pixel size in metres (approximate — DEM is in geographic degrees, NER ~24°N)
        # 1° lat ≈ 111,320 m;  1° lon ≈ 111,320 * cos(lat) m
        avg_lat_rad = np.radians((bounds.top + bounds.bottom) / 2.0)
        res_x_m = abs(transform.a) * 111_320.0 * np.cos(avg_lat_rad)
        res_y_m = abs(transform.e) * 111_320.0
        log.debug("  Pixel size: x=%.1f m  y=%.1f m", res_x_m, res_y_m)

    t0 = time.time()
    slope_deg = _compute_slope(elevation, res_x_m, res_y_m, nodata)

    valid_mask = ~np.isnan(slope_deg)
    valid_vals = slope_deg[valid_mask]
    stats = {
        "valid_pixels": int(valid_mask.sum()),
        "total_pixels": int(slope_deg.size),
        "min_deg": float(np.min(valid_vals)) if valid_vals.size else 0.0,
        "max_deg": float(np.max(valid_vals)) if valid_vals.size else 0.0,
        "mean_deg": float(np.mean(valid_vals)) if valid_vals.size else 0.0,
        "p90_deg": float(np.percentile(valid_vals, 90)) if valid_vals.size else 0.0,
    }
    log.info("  ✓ Slope computed  (%.1f s)", time.time() - t0)
    log.info("  Slope stats — min=%.1f°  max=%.1f°  mean=%.1f°  p90=%.1f°",
             stats["min_deg"], stats["max_deg"], stats["mean_deg"], stats["p90_deg"])
    log.info("  Coverage: %d / %d valid pixels (%.1f%%)",
             stats["valid_pixels"], stats["total_pixels"],
             100.0 * stats["valid_pixels"] / max(stats["total_pixels"], 1))

    return SlopeRaster(
        slope_deg=slope_deg,
        transform=transform,
        crs=crs,
        nodata=np.nan,   # we replaced nodata with NaN
        bounds=bounds,
        valid_min=stats["min_deg"],
        valid_max=stats["max_deg"],
        valid_mean=stats["mean_deg"],
    ), stats


# ---------------------------------------------------------------------------
# Step 3 — Landslide susceptibility raster
# ---------------------------------------------------------------------------

@dataclass
class LandslideSusceptibilityRaster:
    """Wraps the global landslide susceptibility GeoTIFF."""
    data: np.ndarray          # raw band values (float32)
    transform: rasterio.Affine
    crs: CRS
    bounds: rasterio.coords.BoundingBox
    nodata: float
    raw_min: float
    raw_max: float

    def sample(self, lon: float, lat: float) -> Optional[float]:
        """Return raw susceptibility value at (lon, lat), or None."""
        row, col = rasterio.transform.rowcol(self.transform, lon, lat)
        h, w = self.data.shape
        if row < 0 or row >= h or col < 0 or col >= w:
            return None
        val = float(self.data[row, col])
        if val == self.nodata or np.isnan(val):
            return None
        return val

    def normalise(self, raw_val: float) -> float:
        """Normalise raw susceptibility to [0, 1]."""
        span = self.raw_max - self.raw_min
        if span <= 0:
            return 0.0
        return float(np.clip((raw_val - self.raw_min) / span, 0.0, 1.0))


def load_landslide_raster(ls_path: Path,
                           log: logging.Logger) -> LandslideSusceptibilityRaster:
    """Open the global landslide susceptibility GeoTIFF."""
    log.info("━━━ STEP 3: Loading landslide susceptibility raster ━━━")
    log.info("  File: %s  (%.1f MB)", ls_path.name, ls_path.stat().st_size / 1e6)

    with rasterio.open(ls_path) as src:
        log.debug("  CRS:    %s", src.crs)
        log.debug("  Size:   %d × %d px", src.width, src.height)
        log.debug("  Bounds: %s", src.bounds)
        log.debug("  Nodata: %s", src.nodata)

        data = src.read(1).astype(np.float32)
        transform = src.transform
        crs = src.crs
        bounds = src.bounds
        nodata = float(src.nodata) if src.nodata is not None else -9999.0

    data[data == nodata] = np.nan

    valid = data[~np.isnan(data)]
    raw_min = float(np.min(valid)) if valid.size else 0.0
    raw_max = float(np.max(valid)) if valid.size else 1.0

    log.info("  ✓ Susceptibility raster loaded")
    log.info("  Raw value range: [%.3f, %.3f]  mean=%.3f  p90=%.3f",
             raw_min, raw_max,
             float(np.mean(valid)) if valid.size else 0.0,
             float(np.percentile(valid, 90)) if valid.size else 0.0)
    log.info("  Coverage: %d / %d valid pixels (%.1f%%)",
             valid.size, data.size, 100.0 * valid.size / max(data.size, 1))

    return LandslideSusceptibilityRaster(
        data=data,
        transform=transform,
        crs=crs,
        bounds=bounds,
        nodata=np.nan,
        raw_min=raw_min,
        raw_max=raw_max,
    )


# ---------------------------------------------------------------------------
# Step 4 — Per-way scoring
# ---------------------------------------------------------------------------

def _sample_points_along(coords: List[Tuple[float, float]],
                          n: int) -> List[Tuple[float, float]]:
    """
    Return *n* evenly-spaced (lon, lat) points along the LineString defined
    by *coords*, including the start and end.

    Uses shapely's interpolate() on a geographic LineString.  Distances are in
    degrees (cheap approximation — good enough for sampling, not for ETAs).
    """
    line = LineString(coords)
    length = line.length
    if length == 0.0:
        return [coords[0]]
    step = length / max(n - 1, 1)
    pts = [line.interpolate(i * step) for i in range(n)]
    # Always include both endpoints explicitly
    pts[0] = Point(coords[0])
    pts[-1] = Point(coords[-1])
    return [(pt.x, pt.y) for pt in pts]


@dataclass
class WayScore:
    way_id: int
    highway: str
    n_points: int           # sample points attempted
    n_slope_hits: int       # how many had valid DEM data
    n_ls_hits: int          # how many had valid landslide data
    slope_score: float      # ∈ [0, 1]
    landslide_score: float  # ∈ [0, 1]
    risk_score: float       # ∈ [0, 1] — final output


def score_ways(ways: List[RawWay],
               slope_raster: SlopeRaster,
               ls_raster: LandslideSusceptibilityRaster,
               sample_n: int,
               w_slope: float,
               w_landslide: float,
               log: logging.Logger,
               verbose: bool) -> List[WayScore]:
    """
    Score every way in *ways* against both rasters.

    Debuggability:
    - Logs a progress line every 10 000 ways
    - Logs per-way detail at DEBUG level (--verbose)
    - Tracks coverage separately for DEM and landslide rasters
    """
    log.info("━━━ STEP 4: Scoring %d ways (sample_n=%d, w_slope=%.2f, w_ls=%.2f) ━━━",
             len(ways), sample_n, w_slope, w_landslide)

    results: List[WayScore] = []
    no_dem_count = 0
    no_ls_count = 0
    t0 = time.time()
    PROGRESS_EVERY = 10_000

    for idx, way in enumerate(ways):
        if idx > 0 and idx % PROGRESS_EVERY == 0:
            elapsed = time.time() - t0
            rate = idx / elapsed
            eta = (len(ways) - idx) / rate if rate > 0 else 0
            log.info("  … %d / %d ways scored  (%.0f way/s, ETA %.0f s)",
                     idx, len(ways), rate, eta)

        pts = _sample_points_along(way.coords, sample_n)
        n_pts = len(pts)

        # — Slope sampling —
        slope_vals: List[float] = []
        for lon, lat in pts:
            v = slope_raster.sample(lon, lat)
            if v is not None:
                slope_vals.append(v)

        n_slope_hits = len(slope_vals)
        if n_slope_hits > 0:
            mean_slope = float(np.mean(slope_vals))
            slope_score = float(np.clip(mean_slope / SLOPE_SAT_DEG, 0.0, 1.0))
        else:
            slope_score = 0.0
            no_dem_count += 1

        # — Landslide susceptibility sampling —
        ls_vals: List[float] = []
        for lon, lat in pts:
            raw = ls_raster.sample(lon, lat)
            if raw is not None:
                ls_vals.append(ls_raster.normalise(raw))

        n_ls_hits = len(ls_vals)
        if n_ls_hits > 0:
            landslide_score = float(np.clip(np.mean(ls_vals), 0.0, 1.0))
        else:
            landslide_score = 0.0
            no_ls_count += 1

        # — Combine —
        risk_score = float(np.clip(w_slope * slope_score + w_landslide * landslide_score,
                                   0.0, 1.0))

        if verbose:
            log.debug(
                "  way=%d  hwy=%-14s  pts=%d  slope_hits=%d  ls_hits=%d"
                "  slope_sc=%.3f  ls_sc=%.3f  risk=%.3f",
                way.way_id, way.highway, n_pts, n_slope_hits, n_ls_hits,
                slope_score, landslide_score, risk_score,
            )

        results.append(WayScore(
            way_id=way.way_id,
            highway=way.highway,
            n_points=n_pts,
            n_slope_hits=n_slope_hits,
            n_ls_hits=n_ls_hits,
            slope_score=slope_score,
            landslide_score=landslide_score,
            risk_score=risk_score,
        ))

    elapsed = time.time() - t0
    log.info("  ✓ All %d ways scored  (%.1f s,  %.0f way/s)",
             len(results), elapsed, len(results) / max(elapsed, 0.001))
    log.info("  Ways with NO DEM coverage:        %d / %d  (%.1f%%)",
             no_dem_count, len(results), 100.0 * no_dem_count / max(len(results), 1))
    log.info("  Ways with NO landslide coverage:  %d / %d  (%.1f%%)",
             no_ls_count, len(results), 100.0 * no_ls_count / max(len(results), 1))

    # Distribution summary
    scores = np.array([s.risk_score for s in results])
    log.info("  Risk score stats:")
    log.info("    min=%.3f  max=%.3f  mean=%.3f  median=%.3f",
             scores.min(), scores.max(), scores.mean(), np.median(scores))
    log.info("    p25=%.3f  p50=%.3f  p75=%.3f  p90=%.3f  p99=%.3f",
             np.percentile(scores, 25), np.percentile(scores, 50),
             np.percentile(scores, 75), np.percentile(scores, 90),
             np.percentile(scores, 99))

    # Bucket histogram
    buckets = [(0.0, 0.2), (0.2, 0.4), (0.4, 0.6), (0.6, 0.8), (0.8, 1.01)]
    labels   = ["Very low (0–0.2)", "Low (0.2–0.4)", "Medium (0.4–0.6)",
                "High (0.6–0.8)", "Very high (0.8–1.0)"]
    log.info("  Distribution:")
    for (lo, hi), label in zip(buckets, labels):
        cnt = int(((scores >= lo) & (scores < hi)).sum())
        pct = 100.0 * cnt / max(len(results), 1)
        bar = "█" * int(pct / 2)
        log.info("    %-22s  %6d  (%5.1f%%)  %s", label, cnt, pct, bar)

    return results


# ---------------------------------------------------------------------------
# Step 5 — Write outputs
# ---------------------------------------------------------------------------

def write_outputs(results: List[WayScore],
                  out_csv: Path,
                  debug_csv: Optional[Path],
                  stats_json: Optional[Path],
                  extra_stats: dict,
                  log: logging.Logger,
                  dry_run: bool) -> None:
    """Write risk_scores.csv (and optionally the debug CSV + stats JSON)."""
    log.info("━━━ STEP 5: Writing outputs ━━━")

    out_csv.parent.mkdir(parents=True, exist_ok=True)

    if dry_run:
        log.info("  DRY-RUN — skipping final risk_scores.csv write")
    else:
        df_main = pd.DataFrame({
            "way_id":     [r.way_id for r in results],
            "risk_score": [round(r.risk_score, 6) for r in results],
        })
        df_main.to_csv(out_csv, index=False)
        log.info("  ✓ %s  (%d rows)", out_csv, len(df_main))

    if debug_csv is not None:
        df_debug = pd.DataFrame([{
            "way_id":          r.way_id,
            "highway":         r.highway,
            "n_points":        r.n_points,
            "n_slope_hits":    r.n_slope_hits,
            "n_ls_hits":       r.n_ls_hits,
            "slope_score":     round(r.slope_score, 6),
            "landslide_score": round(r.landslide_score, 6),
            "risk_score":      round(r.risk_score, 6),
            "dem_coverage":    round(r.n_slope_hits / max(r.n_points, 1), 3),
            "ls_coverage":     round(r.n_ls_hits / max(r.n_points, 1), 3),
        } for r in results])
        debug_csv.parent.mkdir(parents=True, exist_ok=True)
        df_debug.to_csv(debug_csv, index=False)
        log.info("  ✓ %s  (%d rows)", debug_csv, len(df_debug))

    if stats_json is not None:
        stats_json.parent.mkdir(parents=True, exist_ok=True)
        with open(stats_json, "w", encoding="utf-8") as f:
            json.dump(extra_stats, f, indent=2)
        log.info("  OK %s", stats_json)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def build_arg_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    p.add_argument("--pbf", type=Path, default=DEFAULT_PBF,
                   help="OSM PBF path (default: %(default)s)")
    p.add_argument("--dem", type=Path, default=DEFAULT_DEM,
                   help="DEM GeoTIFF path (default: %(default)s)")
    p.add_argument("--landslide", type=Path, default=DEFAULT_LS,
                   help="Landslide susceptibility GeoTIFF (default: %(default)s)")
    p.add_argument("--out-csv", type=Path, default=DEFAULT_OUT,
                   help="Output risk_scores.csv path (default: %(default)s)")
    p.add_argument("--debug", action="store_true",
                   help="Write debug CSV + stats JSON; enable extra logging")
    p.add_argument("--debug-csv", type=Path, default=DEFAULT_DBG,
                   help="Debug CSV path (default: %(default)s)")
    p.add_argument("--stats-json", type=Path, default=DEFAULT_STS,
                   help="Stats JSON path (default: %(default)s)")
    p.add_argument("--verbose", action="store_true",
                   help="DEBUG-level logging (per-way detail)")
    p.add_argument("--dry-run", action="store_true",
                   help="Process first --dry-run-n ways only; don't write final CSV")
    p.add_argument("--dry-run-n", type=int, default=500,
                   help="Ways to process in dry-run mode (default: %(default)s)")
    p.add_argument("--sample-n", type=int, default=10,
                   help="Sample points per way for raster queries (default: %(default)s)")
    p.add_argument("--slope-weight", type=float, default=0.40,
                   help="Weight for slope component (default: %(default)s)")
    p.add_argument("--landslide-weight", type=float, default=0.60,
                   help="Weight for landslide component (default: %(default)s)")
    return p


def _validate_args(args: argparse.Namespace, log: logging.Logger) -> bool:
    """Return True if all inputs exist and weights sum to ~1."""
    ok = True
    for attr, label in [("pbf", "PBF"), ("dem", "DEM"), ("landslide", "Landslide raster")]:
        p: Path = getattr(args, attr)
        if not p.exists():
            log.error("  ✗ %s not found: %s", label, p)
            ok = False
        else:
            log.info("  ✓ %s: %s  (%.1f MB)", label, p.name, p.stat().st_size / 1e6)

    weight_sum = args.slope_weight + args.landslide_weight
    if abs(weight_sum - 1.0) > 0.01:
        log.warning("  ⚠ Weights sum to %.3f (not 1.0) — risk scores may exceed [0,1] before clip",
                    weight_sum)
    return ok


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main() -> int:
    parser = build_arg_parser()
    args = parser.parse_args()

    log = setup_logging(verbose=args.verbose or args.debug)

    log.info("═" * 60)
    log.info("  NER Router — Static Risk Preprocessor")
    log.info("═" * 60)
    log.info("Configuration:")
    log.info("  dry-run:          %s  (n=%d)", args.dry_run, args.dry_run_n)
    log.info("  debug mode:       %s", args.debug)
    log.info("  sample_n:         %d", args.sample_n)
    log.info("  slope weight:     %.2f", args.slope_weight)
    log.info("  landslide weight: %.2f", args.landslide_weight)
    log.info("  output CSV:       %s", args.out_csv)
    log.info("")

    # Validate inputs
    log.info("Checking inputs …")
    if not _validate_args(args, log):
        log.error("Aborting — fix missing files above.")
        return 1

    total_t0 = time.time()
    # Convert Path objects to strings so the config dict is JSON-serializable
    config_serializable = {
        k: str(v) if isinstance(v, Path) else v
        for k, v in vars(args).items()
    }
    stats_bundle: dict = {"config": config_serializable, "raster_stats": {}}

    # ── Step 1: OSM ways ──────────────────────────────────────────────────
    limit = args.dry_run_n if args.dry_run else None
    ways = extract_ways(args.pbf, log=log, limit=limit)
    if not ways:
        log.error("No ways extracted — check PBF file and HIGHWAY_INCLUDE set.")
        return 1

    # ── Step 2: DEM slope raster ──────────────────────────────────────────
    slope_raster, slope_stats = load_slope_raster(args.dem, log=log)
    stats_bundle["raster_stats"]["dem_slope"] = slope_stats

    # ── Step 3: Landslide susceptibility raster ───────────────────────────
    ls_raster = load_landslide_raster(args.landslide, log=log)

    # ── Step 4: Score ways ────────────────────────────────────────────────
    results = score_ways(
        ways=ways,
        slope_raster=slope_raster,
        ls_raster=ls_raster,
        sample_n=args.sample_n,
        w_slope=args.slope_weight,
        w_landslide=args.landslide_weight,
        log=log,
        verbose=args.verbose,
    )

    # ── Step 5: Write outputs ─────────────────────────────────────────────
    write_outputs(
        results=results,
        out_csv=args.out_csv,
        debug_csv=args.debug_csv if args.debug else None,
        stats_json=args.stats_json if args.debug else None,
        extra_stats=stats_bundle,
        log=log,
        dry_run=args.dry_run,
    )

    log.info("")
    log.info("═" * 60)
    log.info("  Done in %.1f s", time.time() - total_t0)
    if not args.dry_run:
        log.info("  Next step:  python pipeline/inject_static_risk.py")
    log.info("═" * 60)
    return 0


if __name__ == "__main__":
    sys.exit(main())
