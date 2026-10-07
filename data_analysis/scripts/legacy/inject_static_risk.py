#!/usr/bin/env python3
"""
inject_static_risk.py
=====================
Step 1 of the NER router pipeline — tag every OSM highway way in the PBF
with its precomputed base_terrain_risk score so osrm-extract can read it
via the Lua profile.

Reads:
  data/derived/risk_scores.csv          (way_id, risk_score)   ← from preprocess_static_risk.py
  data/raw/north-eastern-zone-260907.osm.pbf

Writes:
  data/raw/ner_tagged.osm.pbf           (same PBF + base_terrain_risk tag on each scored way)

The tagged PBF is the input to osrm/scripts/extract.sh.

Usage
-----
  python pipeline/inject_static_risk.py
  python pipeline/inject_static_risk.py --pbf data/raw/ner.osm.pbf --scores data/derived/risk_scores.csv
  python pipeline/inject_static_risk.py --dry-run        # just count matched ways, no output written
  python pipeline/inject_static_risk.py --verbose        # log every matched way

Debuggability
-------------
  - Logs total ways in PBF, matched count, unmatched count
  - Logs score distribution of matched ways (same buckets as preprocess script)
  - --dry-run: parse + match without writing output PBF
  - --verbose: per-way log of (way_id, risk_score)
"""

from __future__ import annotations

import argparse
import io
import logging
import sys
import time
from pathlib import Path

import osmium
import osmium.replication
import pandas as pd

# Windows UTF-8 fix
if sys.stdout.encoding and sys.stdout.encoding.lower() not in ("utf-8", "utf8"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", line_buffering=True)
if sys.stderr.encoding and sys.stderr.encoding.lower() not in ("utf-8", "utf8"):
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", line_buffering=True)

DATA_ANALYSIS_DIR = Path(__file__).resolve().parent.parent.parent
REPO_ROOT = DATA_ANALYSIS_DIR.parent
DEFAULT_PBF    = DATA_ANALYSIS_DIR / "data" / "derived" / "legacy" / "north-eastern-zone-260907.osm.pbf"
DEFAULT_SCORES = DATA_ANALYSIS_DIR / "data" / "derived" / "legacy" / "risk_scores.csv"
DEFAULT_OUT    = REPO_ROOT / "router" / "data" / "raw" / "ner_tagged.osm.pbf"

TAG_NAME = "base_terrain_risk"


# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

def setup_logging(verbose: bool) -> logging.Logger:
    level = logging.DEBUG if verbose else logging.INFO
    fmt = "%(asctime)s  %(levelname)-8s  %(name)s — %(message)s"
    logging.basicConfig(level=level, format=fmt, datefmt="%H:%M:%S",
                        stream=sys.stdout, force=True)
    for noisy in ("osmium", "rasterio"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    return logging.getLogger("inject_risk")


# ---------------------------------------------------------------------------
# Step 1: Load risk scores
# ---------------------------------------------------------------------------

def load_risk_scores(csv_path: Path, log: logging.Logger) -> dict[int, tuple[float, float | None]]:
    """Load risk_scores.csv → {way_id: (risk_score, base_truck_speed)}."""
    log.info("━━━ STEP 1: Loading risk & speed scores ━━━")
    log.info("  File: %s", csv_path)

    if not csv_path.exists():
        log.error("  ✗ File not found: %s", csv_path)
        log.error("    Run step9_base_rate.py / step10_base_speed.py first.")
        sys.exit(1)

    df = pd.read_csv(csv_path)
    has_speed = "base_truck_speed" in df.columns
    if has_speed:
        score_map = {
            int(wid): (float(r), float(s))
            for wid, r, s in zip(df["way_id"], df["risk_score"], df["base_truck_speed"])
        }
    else:
        score_map = {int(wid): (float(r), None) for wid, r in zip(df["way_id"], df["risk_score"])}

    log.info("  ✓ %d scored ways loaded (has_speed=%s)", len(score_map), has_speed)
    if score_map:
        import numpy as np
        arr = np.array([v[0] for v in score_map.values()])
        log.info("  Risk range:  min=%.3f  max=%.3f  mean=%.3f",
                 arr.min(), arr.max(), arr.mean())
    return score_map


# ---------------------------------------------------------------------------
# Step 2: osmium writer handler — copy PBF, injecting tag on matched ways
# ---------------------------------------------------------------------------

class RiskTagWriter(osmium.SimpleHandler):
    """
    Streams through the PBF and writes a new PBF with base_terrain_risk
    (and base_truck_speed when present) injected on every way whose ID
    appears in score_map.
    """

    def __init__(self, score_map: dict[int, tuple[float, float | None]], writer: osmium.SimpleWriter,
                 log: logging.Logger, verbose: bool):
        super().__init__()
        self.score_map = score_map
        self.writer = writer
        self.log = log
        self.verbose = verbose
        # Stats
        self.n_nodes = 0
        self.n_ways_total = 0
        self.n_ways_tagged = 0
        self.n_relations = 0

    def node(self, n: osmium.osm.Node) -> None:
        self.n_nodes += 1
        self.writer.add_node(n)

    def way(self, w: osmium.osm.Way) -> None:
        self.n_ways_total += 1
        entry = self.score_map.get(w.id)
        if entry is not None:
            score, speed = entry
            self.n_ways_tagged += 1
            new_tags = dict(w.tags)
            new_tags[TAG_NAME] = f"{score:.6f}"
            if speed is not None:
                new_tags["base_truck_speed"] = f"{speed:.2f}"
            if self.verbose:
                self.log.debug("  way %d  %s=%.6f  base_truck_speed=%s", w.id, TAG_NAME, score, speed)
            self.writer.add_way(w.replace(tags=new_tags))
        else:
            self.writer.add_way(w)

    def relation(self, r: osmium.osm.Relation) -> None:
        self.n_relations += 1
        self.writer.add_relation(r)


# ---------------------------------------------------------------------------
# Step 2 (dry-run): count-only handler, no writer
# ---------------------------------------------------------------------------

class DryRunCounter(osmium.SimpleHandler):
    """Same logic as RiskTagWriter but doesn't write anything."""

    def __init__(self, score_map: dict[int, float], log: logging.Logger):
        super().__init__()
        self.score_map = score_map
        self.log = log
        self.n_nodes = 0
        self.n_ways_total = 0
        self.n_ways_tagged = 0
        self.n_relations = 0

    def node(self, n):
        self.n_nodes += 1

    def way(self, w):
        self.n_ways_total += 1
        if w.id in self.score_map:
            self.n_ways_tagged += 1

    def relation(self, r):
        self.n_relations += 1


# ---------------------------------------------------------------------------
# Run injection
# ---------------------------------------------------------------------------

def run_injection(pbf_in: Path, out_pbf: Path, score_map: dict[int, float],
                  log: logging.Logger, verbose: bool, dry_run: bool) -> None:
    log.info("━━━ STEP 2: Injecting %s tags ━━━", TAG_NAME)
    log.info("  Input PBF:  %s  (%.1f MB)", pbf_in.name, pbf_in.stat().st_size / 1e6)
    if dry_run:
        log.info("  Mode:       DRY-RUN — no output written")
    else:
        log.info("  Output PBF: %s", out_pbf)

    t0 = time.time()

    if dry_run:
        handler = DryRunCounter(score_map=score_map, log=log)
        handler.apply_file(str(pbf_in), locations=False)
    else:
        out_pbf.parent.mkdir(parents=True, exist_ok=True)
        with osmium.SimpleWriter(str(out_pbf)) as writer:
            handler = RiskTagWriter(
                score_map=score_map, writer=writer, log=log, verbose=verbose)
            handler.apply_file(str(pbf_in), locations=False)

    elapsed = time.time() - t0
    match_pct = 100.0 * handler.n_ways_tagged / max(handler.n_ways_total, 1)

    log.info("  ✓ Done in %.1f s", elapsed)
    log.info("  Nodes:     %d", handler.n_nodes)
    log.info("  Ways:      %d total  |  %d tagged (%.1f%%)  |  %d untagged",
             handler.n_ways_total, handler.n_ways_tagged, match_pct,
             handler.n_ways_total - handler.n_ways_tagged)
    log.info("  Relations: %d", handler.n_relations)

    if not dry_run:
        out_size = out_pbf.stat().st_size / 1e6
        log.info("  Output:    %s  (%.1f MB)", out_pbf, out_size)

    unmatched_scores = len(score_map) - handler.n_ways_tagged
    if unmatched_scores > 0:
        log.warning("  ⚠ %d ways in risk_scores.csv had no match in PBF",
                    unmatched_scores)
        log.warning("    (normal if scores were computed on a different OSM extract)")


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--pbf", type=Path, default=DEFAULT_PBF)
    p.add_argument("--scores", type=Path, default=DEFAULT_SCORES)
    p.add_argument("--out", type=Path, default=DEFAULT_OUT)
    p.add_argument("--dry-run", action="store_true",
                   help="Count matches without writing output PBF")
    p.add_argument("--verbose", action="store_true",
                   help="Log every matched way")
    return p


def main() -> int:
    args = build_parser().parse_args()
    log = setup_logging(args.verbose)

    log.info("═" * 60)
    log.info("  NER Router — Inject Static Risk Tags")
    log.info("═" * 60)

    for attr, label in [("pbf", "PBF"), ("scores", "Scores CSV")]:
        p: Path = getattr(args, attr)
        if not p.exists():
            log.error("✗ %s not found: %s", label, p)
            return 1
        log.info("  %s: %s", label, p)

    score_map = load_risk_scores(args.scores, log)
    run_injection(args.pbf, args.out, score_map, log, args.verbose, args.dry_run)

    log.info("")
    log.info("═" * 60)
    if not args.dry_run:
        log.info("  Next step:  ./osrm/scripts/extract.sh")
    log.info("═" * 60)
    return 0


if __name__ == "__main__":
    sys.exit(main())
