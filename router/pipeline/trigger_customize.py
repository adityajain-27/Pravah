#!/usr/bin/env python3
"""
trigger_customize.py
====================
Orchestration script — the "hot path" that runs whenever risk weights change.

What it does (in order):
  1. Read the latest segment_weights.csv (from compute_seasonal_weights.py)
  2. Write it to the Docker-mounted path OSRM can see
  3. Run osrm-customize (via Docker) with --segment-speed-file
  4. Hot-swap the updated dataset into the running osrm-routed via osrm-datastore
     so the router picks up changes with zero downtime

This script is intentionally thin orchestration only — no scoring logic lives
here. Scoring is in compute_seasonal_weights.py.

Usage
-----
  python pipeline/trigger_customize.py                        # normal run
  python pipeline/trigger_customize.py --dry-run              # print commands, don't run
  python pipeline/trigger_customize.py --weights-csv path     # custom weights file
  python pipeline/trigger_customize.py --skip-datastore       # customize only, no hot-swap

Debug
-----
  All subprocess calls are logged with the exact command string — copy-paste
  to run manually.  --dry-run shows everything without executing.
"""

from __future__ import annotations

import argparse
import io
import logging
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import List, Optional

# Windows UTF-8 fix
if sys.stdout.encoding and sys.stdout.encoding.lower() not in ("utf-8", "utf8"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", line_buffering=True)
if sys.stderr.encoding and sys.stderr.encoding.lower() not in ("utf-8", "utf8"):
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", line_buffering=True)

REPO_ROOT = Path(__file__).resolve().parent.parent

# This script (running inside pravah-risk-api) invokes `docker compose`,
# which talks to the HOST's Docker daemon via the mounted socket — but any
# volume path in osrm/docker-compose.yml (e.g. "../data/processed:/processed")
# is resolved by the daemon against the HOST filesystem, relative to wherever
# -f points. If this container's own view of the repo (REPO_ROOT, derived
# from __file__ inside the container) isn't the exact same absolute path as
# on the host, the customize/datastore containers mount the wrong — or an
# empty — directory. Silently: `docker compose run` has no way to know the
# command came from inside another container.
#
# The fix deployed alongside this: pravah-risk-api is started with
# `-v /home/ubuntu/Pravah/router:/home/ubuntu/Pravah/router` (identical
# source and target paths) rather than the usual `-v host:/app` remap, so
# REPO_ROOT inside this container IS the real host path, and every relative
# volume in docker-compose.yml resolves the same way for both the CLI
# (running here) and the daemon (running on the host). See router/README's
# "risk-api container" deploy note.
COMPOSE_ROOT = REPO_ROOT

# data/processed/, not data/derived/ — that's where webhook.py and
# sync_disruptions.py both actually write segment_weights.csv.
# data/derived/ holds a *different* file (risk_scores.csv, edge_to_way.pkl —
# see route.py/inject_static_risk.py), so pointing here silently found
# nothing and step_copy_weights exited 1 on every real disruption webhook.
DEFAULT_WEIGHTS_CSV = REPO_ROOT / "data" / "processed" / "segment_weights.csv"
# Path inside the container — must match the volume mount in docker-compose.yml
CONTAINER_DATA_DIR  = "/data"
CONTAINER_WEIGHTS   = "/data/segment_weights.csv"
OSRM_FILE           = "/data/ner_tagged.osrm"

# Docker Compose project / service names.
COMPOSE_FILE = COMPOSE_ROOT / "osrm" / "docker-compose.yml"
OSRM_SERVICE = "osrm-routed"
# osrm-customize (no flags) only rebuilds baseline weights from the profile —
# osrm-customize-weights is the service that actually applies
# --segment-speed-file, which is the entire point of this script running.
OSRM_CUSTOMIZE_SERVICE = "osrm-customize-weights"


def setup_logging(verbose: bool) -> logging.Logger:
    level = logging.DEBUG if verbose else logging.INFO
    fmt = "%(asctime)s  %(levelname)-8s  %(name)s — %(message)s"
    logging.basicConfig(level=level, format=fmt, datefmt="%H:%M:%S",
                        stream=sys.stdout, force=True)
    return logging.getLogger("trigger_customize")


# ---------------------------------------------------------------------------
# Subprocess runner — logs the exact command for copy-paste debugging
# ---------------------------------------------------------------------------

def run_cmd(cmd: List[str], log: logging.Logger,
            dry_run: bool, check: bool = True,
            capture: bool = False) -> Optional[subprocess.CompletedProcess]:
    """
    Run *cmd* as a subprocess, logging the exact command string.

    In dry-run mode: prints the command and returns None.
    On failure: logs stdout+stderr before re-raising.
    """
    cmd_str = " ".join(cmd)
    log.info("  $ %s", cmd_str)

    if dry_run:
        log.info("  [DRY-RUN] — not executed")
        return None

    t0 = time.time()
    try:
        result = subprocess.run(
            cmd,
            check=check,
            capture_output=capture,
            text=True,
        )
        log.info("  → exit 0  (%.1f s)", time.time() - t0)
        if capture and result.stdout:
            for line in result.stdout.splitlines():
                log.debug("    stdout: %s", line)
        return result
    except subprocess.CalledProcessError as e:
        log.error("  → FAILED (exit %d)  (%.1f s)", e.returncode, time.time() - t0)
        if e.stdout:
            log.error("  stdout:\n%s", e.stdout[-2000:])
        if e.stderr:
            log.error("  stderr:\n%s", e.stderr[-2000:])
        raise


# ---------------------------------------------------------------------------
# Steps
# ---------------------------------------------------------------------------

def step_copy_weights(src: Path, log: logging.Logger, dry_run: bool) -> None:
    """
    Copy segment_weights.csv into data/processed/ so it's in the Docker
    volume that osrm-customize can read.
    """
    log.info("━━━ STEP 1: Copy weights CSV to processed/ ━━━")
    dest = REPO_ROOT / "data" / "processed" / "segment_weights.csv"
    dest.parent.mkdir(parents=True, exist_ok=True)
    log.info("  %s → %s", src, dest)
    if not dry_run:
        if not src.exists():
            log.error("  ✗ Weights CSV not found: %s", src)
            log.error("    Run compute_seasonal_weights.py first.")
            sys.exit(1)
        # webhook.py/sync_disruptions.py both already write straight to
        # data/processed/ — the default --weights-csv now points there too,
        # so the common case is src == dest. shutil.copy2 raises
        # SameFileError on that, and it's a no-op anyway (the file this
        # step exists to produce is already in place).
        if src.resolve() != dest.resolve():
            shutil.copy2(src, dest)
        else:
            log.info("  ✓ Already at destination — skipping copy")
        log.info("  ✓ Copied (%.1f KB)", dest.stat().st_size / 1024)
    else:
        log.info("  [DRY-RUN] — not copied")


def step_run_customize(log: logging.Logger, dry_run: bool) -> None:
    """
    Run osrm-customize inside Docker with --segment-speed-file.
    Uses docker compose run (one-shot) against the customize service.
    """
    log.info("━━━ STEP 2: osrm-customize (with segment-speed-file) ━━━")
    # NOT the 'osrm-customize' service — that one runs bare osrm-customize
    # with no --segment-speed-file flag, so it would silently rebuild with
    # baseline weights only and this whole pipeline would have no effect on
    # routing. 'osrm-customize-weights' is the service that actually passes
    # --segment-speed-file /processed/segment_weights.csv.
    cmd = [
        "docker", "compose",
        "-f", str(COMPOSE_FILE),
        "run", "--rm",
        OSRM_CUSTOMIZE_SERVICE,
    ]
    run_cmd(cmd, log, dry_run)


def step_hot_swap(log: logging.Logger, dry_run: bool) -> None:
    """
    Hot-swap the updated dataset into the running osrm-routed via osrm-datastore.
    The datastore service writes to shared memory; osrm-routed picks it up
    immediately without restart.
    """
    log.info("━━━ STEP 3: Hot-swap via osrm-datastore ━━━")
    # Run osrm-datastore inside a container connected to the same data volume
    cmd = [
        "docker", "compose",
        "-f", str(COMPOSE_FILE),
        "run", "--rm",
        "osrm-datastore",
    ]
    run_cmd(cmd, log, dry_run)
    if not dry_run:
        log.info("  ✓ osrm-routed will serve updated weights on the next request")


def step_verify(log: logging.Logger, dry_run: bool) -> None:
    """
    Quick sanity-check: hit the health endpoint of osrm-routed.
    """
    log.info("━━━ STEP 4: Verify osrm-routed is alive ━━━")
    try:
        import urllib.request
        url = "http://localhost:5000/nearest/v1/driving/92.0,24.0"
        log.info("  GET %s", url)
        if not dry_run:
            with urllib.request.urlopen(url, timeout=5) as resp:
                status = resp.status
                log.info("  HTTP %d — osrm-routed healthy", status)
    except Exception as e:
        log.warning("  Could not reach osrm-routed: %s", e)
        log.warning("  (expected if routed not started yet)")


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--weights-csv", type=Path, default=DEFAULT_WEIGHTS_CSV,
                   help="Segment weights CSV to deploy (default: %(default)s)")
    p.add_argument("--dry-run", action="store_true",
                   help="Print all commands without executing them")
    p.add_argument("--skip-datastore", action="store_true",
                   help="Skip the osrm-datastore hot-swap step")
    p.add_argument("--skip-verify", action="store_true",
                   help="Skip the health-check step")
    p.add_argument("--verbose", action="store_true")
    return p


def main() -> int:
    args = build_parser().parse_args()
    log = setup_logging(args.verbose)

    log.info("═" * 60)
    log.info("  NER Router — Trigger osrm-customize")
    log.info("═" * 60)
    log.info("  dry-run:        %s", args.dry_run)
    log.info("  weights CSV:    %s", args.weights_csv)
    log.info("  compose file:   %s", COMPOSE_FILE)

    if not COMPOSE_FILE.exists():
        log.error("  ✗ docker-compose.yml not found: %s", COMPOSE_FILE)
        return 1

    t0 = time.time()

    step_copy_weights(args.weights_csv, log, args.dry_run)
    step_run_customize(log, args.dry_run)

    if not args.skip_datastore:
        step_hot_swap(log, args.dry_run)

    if not args.skip_verify:
        step_verify(log, args.dry_run)

    log.info("")
    log.info("═" * 60)
    log.info("  Done in %.1f s", time.time() - t0)
    log.info("═" * 60)
    return 0


if __name__ == "__main__":
    sys.exit(main())
