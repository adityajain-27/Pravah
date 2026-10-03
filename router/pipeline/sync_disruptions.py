#!/usr/bin/env python3
"""
sync_disruptions.py
===================
Periodic sync job — runs every 30 minutes (or on demand) to push all
currently active disruptions from the ``segments`` DB table into OSRM.

How it works
------------
1. Query the ``segments`` table for every row whose ``current_speed`` is
   lower than ``base_speed`` (i.e. any ongoing disruption, slow-down, or
   blockage — not just what changed in the last 30 minutes).
2. Write those rows as ``from_osm_node_id, to_osm_node_id, speed`` to
   ``data/processed/segment_weights.csv``.
3. Invoke ``trigger_customize.py`` (which runs osrm-customize + osrm-datastore)
   so the updated weights go live with zero downtime.

Why all active disruptions (not just the 30-min delta)
-------------------------------------------------------
osrm-customize performs a **full graph rebuild** from the base extraction
every time it runs.  Any segment omitted from the speed file automatically
reverts to its baseline extraction speed.  Sending only the delta would
silently restore earlier disruptions that haven't been cleared yet.

DB connection
-------------
Configure via environment variables (or a .env file):
  SEGMENTS_DB_URL   PostgreSQL DSN, e.g.
                    postgresql://user:pass@host:5432/pravah
                    (defaults to sqlite:///data/derived/segments.db for
                    local development without Postgres)

The ``segments`` table must have at minimum:
  from_osm_node_id  INTEGER  NOT NULL
  to_osm_node_id    INTEGER  NOT NULL
  current_speed     REAL     NOT NULL   -- km/h; OSRM requires > 0
  base_speed        REAL     NOT NULL   -- km/h; speed when road is clear

Usage
-----
  python pipeline/sync_disruptions.py               # normal run
  python pipeline/sync_disruptions.py --dry-run     # print CSV, don't write / run
  python pipeline/sync_disruptions.py --skip-customize  # write CSV only
  python pipeline/sync_disruptions.py --db-url postgresql://...

Scheduling (cron example)
--------------------------
  */30 * * * *  cd /app && python pipeline/sync_disruptions.py >> logs/sync.log 2>&1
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

# Minimum speed OSRM accepts — never send 0 (division by zero in OSRM internals)
OSRM_MIN_SPEED = 1.0  # km/h; effectively blocks the road for routing purposes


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
    Read DB URL from environment.  Falls back to a local SQLite file for
    development without a running Postgres instance.
    """
    return os.environ.get(
        "SEGMENTS_DB_URL",
        f"sqlite:///{REPO_ROOT / 'data' / 'derived' / 'segments.db'}"
    )


def fetch_active_disruptions(db_url: str,
                              log: logging.Logger) -> List[Tuple[int, int, float]]:
    """
    Return every segment whose ``current_speed < base_speed``.

    Returns a list of (from_osm_node_id, to_osm_node_id, current_speed).

    current_speed is already in km/h (as stored in the DB).  The caller is
    responsible for clamping it to OSRM_MIN_SPEED before writing the CSV.
    """
    log.info("━━━ STEP 1: Query active disruptions from DB ━━━")
    log.info("  DB: %s", db_url)

    try:
        # SQLAlchemy works for both Postgres and SQLite with the same API
        from sqlalchemy import create_engine, text
        engine = create_engine(db_url)
        query = text("""
            SELECT n1.osm_node_id                                            AS from_osm_node_id,
                   n2.osm_node_id                                            AS to_osm_node_id,
                   GREATEST(1.0, ROUND(s.current_speed::numeric, 2))::float AS current_speed
              FROM road_segments s
              JOIN segment_osm_nodes n1 ON n1.segment_id = s.segment_id
              JOIN segment_osm_nodes n2 ON n2.segment_id = s.segment_id
                                        AND n2.seq = n1.seq + 1
             WHERE s.current_speed IS NOT NULL
               AND s.base_speed    IS NOT NULL
               AND s.current_speed < s.base_speed
        """)
        with engine.connect() as conn:
            rows = conn.execute(query).fetchall()

        log.info("  ✓ %d consecutive OSM node pairs found for disrupted segments", len(rows))
        return [(int(r[0]), int(r[1]), float(r[2])) for r in rows]

    except Exception as exc:
        log.error("  ✗ DB query failed: %s", exc)
        log.error("  Set SEGMENTS_DB_URL or check the segments table schema.")
        raise


# ---------------------------------------------------------------------------
# CSV writer
# ---------------------------------------------------------------------------

def write_speed_csv(rows: List[Tuple[int, int, float]],
                    out_path: Path,
                    log: logging.Logger,
                    dry_run: bool) -> None:
    """
    Write ``from_node,to_node,speed`` CSV that osrm-customize reads.

    Headerless — osrm-customize's --segment-speed-file parser rejects a
    header row as malformed. If ``rows`` is empty, the file is written
    completely empty (zero rows, zero header). osrm-customize with an empty
    speed file performs a clean baseline-only customize, which is the
    correct behaviour when no disruptions are currently active.
    """
    log.info("━━━ STEP 2: Write segment_weights.csv ━━━")

    data = [
        {
            "from_node": fn,
            "to_node":   tn,
            "speed":     round(max(OSRM_MIN_SPEED, spd), 3),
        }
        for fn, tn, spd in rows
    ]
    df = pd.DataFrame(data, columns=["from_node", "to_node", "speed"])

    if dry_run:
        log.info("  DRY-RUN — first 10 rows that would be written:")
        print(df.head(10).to_string(index=False))
        log.info("  Total: %d rows (not written)", len(df))
        return

    out_path.parent.mkdir(parents=True, exist_ok=True)
    # header=False — see webhook.py's identical fix: osrm-customize's
    # --segment-speed-file parser rejects a header row as malformed.
    df.to_csv(out_path, index=False, header=False)
    log.info("  ✓ Written: %s  (%d rows)", out_path, len(df))

    if len(rows) == 0:
        log.info("  (empty file — all segments at baseline speed)")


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
                   help="SQLAlchemy DB URL (overrides SEGMENTS_DB_URL env var)")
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
    log.info("  NER Router — Sync Disruptions → OSRM")
    log.info("═" * 60)

    db_url = args.db_url or _get_db_url()
    t0 = time.time()

    # 1. Fetch all currently active disruptions from DB
    rows = fetch_active_disruptions(db_url, log)

    # 2. Write segment_weights.csv
    write_speed_csv(rows, args.out, log, args.dry_run)

    # 3. Trigger osrm-customize + hot-swap (unless skipped)
    if not args.skip_customize:
        trigger_customize(log, args.dry_run)
    else:
        log.info("  (--skip-customize: skipping osrm-customize step)")

    log.info("")
    log.info("═" * 60)
    log.info("  Done in %.1f s  |  %d segments synced to OSRM",
             time.time() - t0, len(rows))
    log.info("═" * 60)
    return 0


if __name__ == "__main__":
    sys.exit(main())
