#!/usr/bin/env python3
"""
sync_disruptions.py
===================
Periodic sync job — runs every 30 minutes (or on demand) to push the
30-minute delta of updated road segments from the DB into OSRM.

How it works
------------
1. Query ``road_segments`` joined with ``segment_state`` for every segment
   whose ``segment_state.updated_at`` is within the last ``--window-minutes``
   (default: 35 minutes, giving a 5-minute overlap buffer for a 30-minute cron).
2. Because ``osrm-customize`` mutates ``.osrm.ebg`` and ``.osrm.enw`` **in-place
   permanently**, only the delta segments that changed in the window need to be
   written to ``data/processed/segment_weights.csv`` as 4 headerless columns:
     ``from_node, to_node, current_speed, current_rate``
   This single query naturally handles BOTH:
     - **Newly disrupted / slowed segments** (writes their penalized
       ``current_speed`` and ``current_rate``), AND
     - **Decayed / restored segments** whose ``segment_state.updated_at`` was
       updated when they returned to ``base_speed`` and ``base_rate`` (writes
       their restored ``base_speed`` and ``base_rate`` so OSRM overwrites the
       previously slowed edge in ``.osrm.ebg``).
3. If zero segments changed in the window, ``osrm-customize`` is skipped.
   Otherwise ``trigger_customize.py`` runs ``osrm-customize`` + ``osrm-datastore``
   so the updated weights go live with zero downtime.

Usage
-----
  python pipeline/sync_disruptions.py                     # 35-min delta sync
  python pipeline/sync_disruptions.py --window-minutes 60 # 60-min delta sync
  python pipeline/sync_disruptions.py --all-active        # all non-baseline segments
  python pipeline/sync_disruptions.py --baseline          # all segments' base_speed & base_rate
  python pipeline/sync_disruptions.py --dry-run           # preview CSV, don't write / run
  python pipeline/sync_disruptions.py --skip-customize    # write CSV only
"""

from __future__ import annotations

import argparse
import io
import logging
import os
import sys
import time
from pathlib import Path
from typing import List, Tuple

import pandas as pd

# Windows UTF-8 fix
if sys.stdout.encoding and sys.stdout.encoding.lower() not in ("utf-8", "utf8"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", line_buffering=True)
if sys.stderr.encoding and sys.stderr.encoding.lower() not in ("utf-8", "utf8"):
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", line_buffering=True)

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = REPO_ROOT / "data" / "processed" / "segment_weights.csv"

# Minimum speed and rate OSRM accepts — never send 0 (division by zero in OSRM internals)
OSRM_MIN_SPEED = 1.0   # km/h; effectively blocks the road for routing purposes
OSRM_MIN_RATE  = 0.01  # minimum valid routing rate (weight = length_m / rate)


# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

def setup_logging(verbose: bool) -> logging.Logger:
    level = logging.DEBUG if verbose else logging.INFO
    fmt = "%(asctime)s  %(levelname)-8s  %(name)s — %(message)s"
    logging.basicConfig(level=level, format=fmt, datefmt="%H:%M:%S",
                        stream=sys.stdout, force=True)
    return logging.getLogger("sync_disruptions")


# ---------------------------------------------------------------------------
# DB helpers
# ---------------------------------------------------------------------------

def _get_db_url() -> str:
    """
    Read DB URL from environment.
    """
    url = os.environ.get("SEGMENTS_DB_URL") or os.environ.get("DATABASE_URL")
    if url:
        return url.split("?")[0]
    return f"sqlite:///{REPO_ROOT / 'data' / 'derived' / 'segments.db'}"


def _expand_directed_edges(raw_rows) -> List[Tuple[int, int, float, float]]:
    """
    Expand consecutive OSM node pairs into directed OSRM edges (both forward
    and reverse when oneway != 'yes'), deduplicating (from_node, to_node).
    """
    seen = set()
    edges: List[Tuple[int, int, float, float]] = []
    for fn, tn, oneway, spd, rt in raw_rows:
        if fn is None or tn is None:
            continue
        fn_i, tn_i = int(fn), int(tn)
        spd_f = float(spd)
        rt_f = float(rt)

        fwd = (fn_i, tn_i)
        if fwd not in seen:
            seen.add(fwd)
            edges.append((fn_i, tn_i, spd_f, rt_f))

        if str(oneway or "no").lower() != "yes":
            rev = (tn_i, fn_i)
            if rev not in seen:
                seen.add(rev)
                edges.append((tn_i, fn_i, spd_f, rt_f))
    return edges


def fetch_delta_segments(db_url: str,
                         window_minutes: int,
                         log: logging.Logger) -> List[Tuple[int, int, float, float]]:
    """
    Return every directed OSRM edge whose segment state was updated within the
    last ``window_minutes`` (capturing both newly disrupted segments and
    segments that decayed or were restored back to base_speed / base_rate).
    """
    log.info("━━━ STEP 1 (DELTA): Query segments updated in last %d min from DB ━━━", window_minutes)

    try:
        from sqlalchemy import create_engine, text
        engine = create_engine(db_url)
        query = text("""
            SELECT n1.osm_node_id                                                       AS from_osm_node_id,
                   n2.osm_node_id                                                       AS to_osm_node_id,
                   COALESCE(s.oneway, 'no')                                             AS oneway,
                   GREATEST(1.0, ROUND(COALESCE(s.current_speed, s.base_speed, 20.0)::numeric, 2))::float AS current_speed,
                   GREATEST(0.01, ROUND(COALESCE(s.current_rate, s.base_rate, COALESCE(s.current_speed, s.base_speed, 20.0) / 3.6)::numeric, 4))::float AS current_rate
              FROM road_segments s
              JOIN segment_state st     ON st.segment_id = s.segment_id
              JOIN segment_osm_nodes n1 ON n1.segment_id = s.segment_id
              JOIN segment_osm_nodes n2 ON n2.segment_id = s.segment_id
                                        AND n2.seq = n1.seq + 1
             WHERE st.updated_at >= NOW() - (:mins * INTERVAL '1 minute')
        """)
        with engine.connect() as conn:
            rows = conn.execute(query, {"mins": int(window_minutes)}).fetchall()

        edges = _expand_directed_edges(rows)
        log.info("  ✓ %d directed OSRM node pairs found in %d-min delta window", len(edges), window_minutes)
        return edges

    except Exception as exc:
        log.error("  ✗ Delta DB query failed: %s", exc)
        log.error("  Set SEGMENTS_DB_URL / DATABASE_URL or check the road_segments & segment_state schema.")
        raise


def fetch_active_disruptions(db_url: str,
                              log: logging.Logger) -> List[Tuple[int, int, float, float]]:
    """
    Return every directed OSRM edge whose segment currently has
    ``current_speed < base_speed`` or ``current_rate < base_rate``.
    Used only when ``--all-active`` is explicitly requested.
    """
    log.info("━━━ STEP 1 (ALL-ACTIVE): Query all active non-baseline segments from DB ━━━")

    try:
        from sqlalchemy import create_engine, text
        engine = create_engine(db_url)
        query = text("""
            SELECT n1.osm_node_id                                                       AS from_osm_node_id,
                   n2.osm_node_id                                                       AS to_osm_node_id,
                   COALESCE(s.oneway, 'no')                                             AS oneway,
                   GREATEST(1.0, ROUND(s.current_speed::numeric, 2))::float             AS current_speed,
                   GREATEST(0.01, ROUND(COALESCE(s.current_rate, s.base_rate, s.current_speed / 3.6)::numeric, 4))::float AS current_rate
              FROM road_segments s
              JOIN segment_osm_nodes n1 ON n1.segment_id = s.segment_id
              JOIN segment_osm_nodes n2 ON n2.segment_id = s.segment_id
                                        AND n2.seq = n1.seq + 1
             WHERE (s.current_speed IS NOT NULL AND s.base_speed IS NOT NULL AND s.current_speed < s.base_speed)
                OR (s.current_rate  IS NOT NULL AND s.base_rate  IS NOT NULL AND s.current_rate  < s.base_rate)
        """)
        with engine.connect() as conn:
            rows = conn.execute(query).fetchall()

        edges = _expand_directed_edges(rows)
        log.info("  ✓ %d directed OSRM node pairs found for active disruptions", len(edges))
        return edges

    except Exception as exc:
        log.error("  ✗ DB query failed: %s", exc)
        raise


def fetch_baseline_weights(db_url: str,
                            log: logging.Logger) -> List[Tuple[int, int, float, float]]:
    """
    Return ALL segments' baseline `(from_node, to_node, base_speed, base_rate)`
    across the entire road network for initial post-partition `osrm-customize`.
    """
    log.info("━━━ STEP 1 (BASELINE): Query all segments' base_speed & base_rate from DB ━━━")

    try:
        from sqlalchemy import create_engine, text
        engine = create_engine(db_url)
        query = text("""
            SELECT n1.osm_node_id                                                       AS from_osm_node_id,
                   n2.osm_node_id                                                       AS to_osm_node_id,
                   COALESCE(s.oneway, 'no')                                             AS oneway,
                   GREATEST(1.0, ROUND(COALESCE(s.base_speed, 20.0)::numeric, 2))::float AS base_speed,
                   GREATEST(0.01, ROUND(COALESCE(s.base_rate, COALESCE(s.base_speed, 20.0) / 3.6)::numeric, 4))::float AS base_rate
              FROM road_segments s
              JOIN segment_osm_nodes n1 ON n1.segment_id = s.segment_id
              JOIN segment_osm_nodes n2 ON n2.segment_id = s.segment_id
                                        AND n2.seq = n1.seq + 1
        """)
        with engine.connect() as conn:
            rows = conn.execute(query).fetchall()

        edges = _expand_directed_edges(rows)
        log.info("  ✓ %d directed OSRM node pairs exported for baseline weights", len(edges))
        return edges

    except Exception as exc:
        log.error("  ✗ Baseline DB query failed: %s", exc)
        raise


# ---------------------------------------------------------------------------
# CSV writer
# ---------------------------------------------------------------------------

def write_speed_csv(rows: List[Tuple[int, int, float, float]],
                    out_path: Path,
                    log: logging.Logger,
                    dry_run: bool) -> None:
    """
    Write 4-column ``from_node,to_node,speed,rate`` CSV that osrm-customize reads.

    Headerless — osrm-customize's --segment-speed-file parser rejects a
    header row as malformed.
    """
    log.info("━━━ STEP 2: Write 4-column weights CSV (%s) ━━━", out_path.name)

    data = [
        {
            "from_node": fn,
            "to_node":   tn,
            "speed":     round(max(OSRM_MIN_SPEED, spd), 3),
            "rate":      round(max(OSRM_MIN_RATE, rt), 4),
        }
        for fn, tn, spd, rt in rows
    ]
    df = pd.DataFrame(data, columns=["from_node", "to_node", "speed", "rate"])

    if dry_run:
        log.info("  DRY-RUN — first 10 rows that would be written:")
        print(df.head(10).to_string(index=False))
        log.info("  Total: %d rows (not written)", len(df))
        return

    out_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out_path, index=False, header=False)
    log.info("  ✓ Written: %s  (%d rows, 4 columns: from_node,to_node,speed,rate)", out_path, len(df))


# ---------------------------------------------------------------------------
# Trigger customize
# ---------------------------------------------------------------------------

def trigger_customize(log: logging.Logger, dry_run: bool) -> None:
    """
    Delegate to trigger_customize.py so osrm-customize + osrm-datastore
    run in the correct Docker context without duplicating that logic here.
    """
    log.info("━━━ STEP 3: Trigger osrm-customize + hot-swap ━━━")
    trigger_script = REPO_ROOT / "pipeline" / "trigger_customize.py"

    cmd = [sys.executable, str(trigger_script)]
    if dry_run:
        cmd.append("--dry-run")

    import subprocess
    cmd_str = " ".join(cmd)
    log.info("  $ %s", cmd_str)
    if not dry_run:
        t0 = time.time()
        result = subprocess.run(cmd, check=True)
        log.info("  ✓ trigger_customize finished (exit %d, %.1f s)",
                 result.returncode, time.time() - t0)
    else:
        log.info("  [DRY-RUN] — not executed")


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    p.add_argument("--db-url", default=None,
                   help="SQLAlchemy DB URL (overrides SEGMENTS_DB_URL / DATABASE_URL env var)")
    p.add_argument("--window-minutes", type=int, default=35,
                   help="Delta lookback window in minutes on segment_state.updated_at (default: %(default)s)")
    p.add_argument("--all-active", action="store_true",
                   help="Query all currently active non-baseline segments instead of only the delta window")
    p.add_argument("--baseline", action="store_true",
                   help="Export ALL segments' (from_node, to_node, base_speed, base_rate) to segment_weights.csv")
    p.add_argument("--out", type=Path, default=DEFAULT_OUT,
                   help="Output CSV path (default: %(default)s)")
    p.add_argument("--dry-run", action="store_true",
                   help="Print CSV preview without writing or triggering customize")
    p.add_argument("--skip-customize", action="store_true",
                   help="Write CSV but skip osrm-customize / osrm-datastore")
    p.add_argument("--verbose", action="store_true")
    return p


def main() -> int:
    args = build_parser().parse_args()
    log = setup_logging(args.verbose)

    log.info("═" * 60)
    log.info("  NER Router — Sync Segment Weights (speed + rate) → OSRM")
    log.info("═" * 60)

    db_url = args.db_url or _get_db_url()
    t0 = time.time()

    # 1. Fetch delta (default), all-active, or baseline weights
    if args.baseline:
        rows = fetch_baseline_weights(db_url, log)
    elif args.all_active:
        rows = fetch_active_disruptions(db_url, log)
    else:
        rows = fetch_delta_segments(db_url, args.window_minutes, log)

    # If running in delta mode and nothing changed in the window, skip customize
    if len(rows) == 0 and not args.baseline and not args.all_active:
        log.info("  ✓ 0 segments changed in the last %d minutes — skipping osrm-customize.",
                 args.window_minutes)
        log.info("═" * 60)
        return 0

    # 2. Write 4-column CSV (from_node, to_node, speed, rate)
    write_speed_csv(rows, args.out, log, args.dry_run)

    # 3. Trigger osrm-customize + hot-swap (unless skipped)
    if not args.skip_customize:
        trigger_customize(log, args.dry_run)
    else:
        log.info("  (--skip-customize: skipping osrm-customize step)")

    log.info("")
    log.info("═" * 60)
    log.info("  Done in %.1f s  |  %d directed edges synced to OSRM",
             time.time() - t0, len(rows))
    log.info("═" * 60)
    return 0


if __name__ == "__main__":
    sys.exit(main())
