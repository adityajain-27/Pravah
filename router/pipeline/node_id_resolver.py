#!/usr/bin/env python3
"""
node_id_resolver.py
===================
Two utilities that translate between OSM way IDs / geographic coordinates
and OSRM internal graph edge (from_node, to_node) pairs — the identifier
format that OSRM's segment-speed-file / segment-weight-file CSV requires.

Classes
-------
NodeIdResolver
    Parses the --generate-edge-lookup output produced by osrm-extract and
    builds a way_id → [(from_node, to_node), ...] index.
    Also exposes expand_way_scores() for bulk way-keyed updates.

DisruptionResolver
    Builds an R-tree spatial index over per-edge geometries (derived from
    OSM node coordinates), and snaps an incoming disruption coordinate
    (lon, lat) to the specific graph edge(s) it falls on — with an optional
    buffer radius so a report covering a stretch of road affects all edges
    within that stretch.

Usage
-----
  from pipeline.node_id_resolver import NodeIdResolver, DisruptionResolver

  # After osrm-extract --generate-edge-lookup:
  resolver = NodeIdResolver("data/processed/ner_tagged.osrm.edges")
  edge_map = resolver.expand_way_scores({12345678: 0.72, ...})
  # → {(from_node, to_node): 0.72, ...}

  d_resolver = DisruptionResolver(resolver)
  edges = d_resolver.edges_for_point(lon=93.12, lat=24.81, radius_m=200)

Debug
-----
  python pipeline/node_id_resolver.py --edge-file data/processed/ner_tagged.osrm.edges --stats
  python pipeline/node_id_resolver.py --snap 93.12 24.81 --radius 200
"""

from __future__ import annotations

import argparse
import io
import logging
import math
import struct
import sys
import time
from pathlib import Path
from typing import Dict, Iterator, List, Optional, Tuple

import osmium  # pip package: osmium

# Windows UTF-8 fix
if sys.stdout.encoding and sys.stdout.encoding.lower() not in ("utf-8", "utf8"):
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", line_buffering=True)

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_EDGE_FILE = REPO_ROOT / "data" / "processed" / "ner_tagged.osrm.edges"

log = logging.getLogger("node_resolver")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _haversine_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    """Great-circle distance between two WGS84 points, in metres."""
    R = 6_371_000.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (math.sin(dlat / 2) ** 2
         + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2))
         * math.sin(dlon / 2) ** 2)
    return 2 * R * math.asin(math.sqrt(a))


def _point_to_segment_dist_m(px: float, py: float,
                              ax: float, ay: float,
                              bx: float, by: float) -> float:
    """
    Approximate distance (metres) from point P to line segment AB.
    Works fine for the short segments we deal with here (< ~1 km).
    Uses a simple projection onto the segment.
    """
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return _haversine_m(px, py, ax, ay)
    t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    cx = ax + t * dx
    cy = ay + t * dy
    return _haversine_m(px, py, cx, cy)


# ---------------------------------------------------------------------------
# NodeIdResolver
# ---------------------------------------------------------------------------

# OSRM edge-lookup format (--generate-edge-lookup):
# Text CSV: way_id, from_node, to_node  (one edge per line)
# (The exact format can vary by OSRM version; we handle the common TSV/CSV form)

class NodeIdResolver:
    """
    Parses the edge-lookup file produced by:
        osrm-extract --generate-edge-lookup <pbf>

    Provides:
      way_to_edges(way_id)             → [(from_node, to_node), ...]
      all_way_ids()                    → set of known way IDs
      expand_way_scores(score_dict)    → {(from, to): score} for all matching edges
    """

    def __init__(self, edge_file: Optional[Path] = None,
                 log: Optional[logging.Logger] = None):
        self._log = log or logging.getLogger("node_resolver")
        # way_id → list of (from_node, to_node)
        self._way_edges: Dict[int, List[Tuple[int, int]]] = {}
        if edge_file is not None:
            self.load(edge_file)

    # ---- Loading ----

    def load(self, edge_file: Path) -> None:
        """Parse the edge-lookup file into the internal index."""
        self._log.info("━━━ NodeIdResolver: loading edge-lookup ━━━")
        self._log.info("  File: %s", edge_file)
        if not edge_file.exists():
            raise FileNotFoundError(
                f"Edge-lookup file not found: {edge_file}\n"
                "Run osrm/scripts/extract.sh with --generate-edge-lookup first."
            )

        t0 = time.time()
        n_lines = 0
        with open(edge_file, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#"):
                    continue
                parts = line.split(",") if "," in line else line.split()
                if len(parts) < 3:
                    continue
                try:
                    way_id, from_node, to_node = int(parts[0]), int(parts[1]), int(parts[2])
                except ValueError:
                    continue
                self._way_edges.setdefault(way_id, []).append((from_node, to_node))
                n_lines += 1

        n_ways = len(self._way_edges)
        n_edges = sum(len(v) for v in self._way_edges.values())
        self._log.info("  ✓ %d lines → %d ways, %d edges  (%.1f s)",
                       n_lines, n_ways, n_edges, time.time() - t0)
        self._log.info("  Avg edges/way: %.1f", n_edges / max(n_ways, 1))

    # ---- Queries ----

    def way_to_edges(self, way_id: int) -> List[Tuple[int, int]]:
        """Return all (from_node, to_node) pairs for this OSM way."""
        return self._way_edges.get(way_id, [])

    def all_way_ids(self) -> set:
        return set(self._way_edges.keys())

    def expand_way_scores(self, score_dict: Dict[int, float]
                          ) -> Dict[Tuple[int, int], float]:
        """
        Given {way_id: risk_score}, return {(from_node, to_node): risk_score}
        for every graph edge that each way produced.

        Ways missing from the edge-lookup index are silently skipped
        (logged at DEBUG level).
        """
        result: Dict[Tuple[int, int], float] = {}
        n_matched = 0
        n_missing = 0
        for way_id, score in score_dict.items():
            edges = self._way_edges.get(way_id)
            if edges:
                for edge in edges:
                    result[edge] = score
                n_matched += 1
            else:
                n_missing += 1
                self._log.debug("  way %d not in edge-lookup index", way_id)

        self._log.info("expand_way_scores: %d ways → %d edges  (%d ways not in index)",
                       n_matched, len(result), n_missing)
        return result

    def __len__(self) -> int:
        return len(self._way_edges)

    def __repr__(self) -> str:
        return f"NodeIdResolver({len(self._way_edges)} ways)"


# ---------------------------------------------------------------------------
# DisruptionResolver — spatial R-tree over edge geometries
# ---------------------------------------------------------------------------

try:
    from rtree import index as rtree_index
    _RTREE_AVAILABLE = True
except ImportError:
    _RTREE_AVAILABLE = False
    rtree_index = None


class DisruptionResolver:
    """
    Snaps an incoming disruption coordinate (lon, lat) to specific OSRM
    graph edges, using a spatial R-tree over all edge geometries.

    Edge geometries are derived from the OSM node coordinates in the PBF.
    You must call build_index() before querying.

    Usage
    -----
      dr = DisruptionResolver(node_resolver)
      dr.build_index(pbf_path)          # one-time, reads node coords from PBF

      edges = dr.edges_for_point(lon=93.12, lat=24.81)
      edges = dr.edges_for_point(lon=93.12, lat=24.81, radius_m=300)
    """

    def __init__(self, node_resolver: NodeIdResolver,
                 log: Optional[logging.Logger] = None):
        self._resolver = node_resolver
        self._log = log or logging.getLogger("node_resolver.disruption")
        # edge_id → (from_node, to_node, [(lon, lat), ...])
        self._edges: List[Tuple[int, int, List[Tuple[float, float]]]] = []
        self._rtree: Optional[object] = None
        self._built = False

        if not _RTREE_AVAILABLE:
            self._log.warning("rtree package not installed — DisruptionResolver "
                              "will use slow linear scan fallback. "
                              "Install with: pip install rtree")

    # ---- Build ----

    def build_index(self, pbf_path: Path) -> None:
        """
        Read OSM node coordinates from *pbf_path*, build a geometry for every
        known edge, and insert all edges into the R-tree.
        """
        self._log.info("━━━ DisruptionResolver: building spatial index ━━━")
        self._log.info("  PBF: %s", pbf_path)

        # Pass 1: collect node coordinates
        node_coords = _NodeCoordCollector()
        self._log.info("  Pass 1/2 — collecting node coordinates …")
        t0 = time.time()
        node_coords.apply_file(str(pbf_path), locations=True)
        self._log.info("  → %d nodes  (%.1f s)", len(node_coords.coords), time.time() - t0)

        # Pass 2: build edge geometries
        self._log.info("  Pass 2/2 — building edge geometries …")
        t0 = time.time()
        n_edges_built = 0
        n_edges_missing = 0

        if _RTREE_AVAILABLE:
            idx = rtree_index.Index()
        else:
            idx = None

        edge_list = []
        i = 0
        for way_id, edges in self._resolver._way_edges.items():
            # We need the ordered node list for this way — stored in the resolver
            # The DisruptionResolver gets it from the PBF node coords
            # (edges carry from_node, to_node but not coordinates)
            pass   # see _NodeCoordCollector for per-edge geometry below

        # Actually, we need the way's node list order to build segment geometry.
        # Build way→nodes index from a second PBF pass.
        way_nodes = _WayNodeCollector(set(self._resolver.all_way_ids()))
        way_nodes.apply_file(str(pbf_path), locations=False)
        self._log.info("  → %d way-node lists collected  (%.1f s)",
                       len(way_nodes.way_to_nodes), time.time() - t0)

        # Build R-tree from edge segments
        t0 = time.time()
        for way_id, edges in self._resolver._way_edges.items():
            node_list = way_nodes.way_to_nodes.get(way_id, [])
            if len(node_list) < 2:
                n_edges_missing += len(edges)
                continue

            # Split node_list into per-edge (from_node, to_node) segments
            # A way [A,B,C,D] → edges (A,B), (B,C), (C,D) in OSRM
            coords = [node_coords.coords.get(n) for n in node_list]
            coords = [c for c in coords if c is not None]
            if len(coords) < 2:
                n_edges_missing += len(edges)
                continue

            # Each consecutive pair of coords is a sub-segment
            for seg_idx in range(len(coords) - 1):
                lon1, lat1 = coords[seg_idx]
                lon2, lat2 = coords[seg_idx + 1]
                # Bounding box for R-tree
                min_lon = min(lon1, lon2)
                min_lat = min(lat1, lat2)
                max_lon = max(lon1, lon2)
                max_lat = max(lat1, lat2)

                # Find which edge this sub-segment belongs to (approximation:
                # use the edge pair whose from_node is closest to coords[seg_idx])
                # For simplicity, assign to the first matching edge
                from_n = node_list[seg_idx] if seg_idx < len(node_list) else node_list[0]
                to_n = node_list[seg_idx + 1] if seg_idx + 1 < len(node_list) else node_list[-1]

                seg = (from_n, to_n, [(lon1, lat1), (lon2, lat2)])
                edge_list.append(seg)

                if idx is not None:
                    idx.insert(i, (min_lon, min_lat, max_lon, max_lat))
                i += 1
                n_edges_built += 1

        self._edges = edge_list
        self._rtree = idx
        self._built = True

        self._log.info("  ✓ R-tree built: %d segments indexed  (%.1f s)",
                       n_edges_built, time.time() - t0)
        if n_edges_missing > 0:
            self._log.warning("  ⚠ %d edges had missing node coordinates", n_edges_missing)

    # ---- Query ----

    def edges_for_point(self, lon: float, lat: float,
                        radius_m: float = 100.0
                        ) -> List[Tuple[int, int]]:
        """
        Return all (from_node, to_node) edge pairs within *radius_m* metres
        of (lon, lat).  Returns closest edge if nothing is within radius.
        """
        if not self._built:
            raise RuntimeError("Call build_index() before querying.")

        # Convert radius to approximate degree bounds for R-tree candidate filter
        deg_lat = radius_m / 111_320.0
        deg_lon = radius_m / (111_320.0 * max(abs(math.cos(math.radians(lat))), 0.001))

        if self._rtree is not None:
            candidates = list(self._rtree.intersection(
                (lon - deg_lon, lat - deg_lat, lon + deg_lon, lat + deg_lat)))
        else:
            candidates = list(range(len(self._edges)))  # linear scan fallback

        matched: List[Tuple[int, int]] = []
        best_dist = float("inf")
        best_edge: Optional[Tuple[int, int]] = None

        for idx in candidates:
            from_n, to_n, seg_coords = self._edges[idx]
            for j in range(len(seg_coords) - 1):
                lx1, ly1 = seg_coords[j]
                lx2, ly2 = seg_coords[j + 1]
                d = _point_to_segment_dist_m(lon, lat, lx1, ly1, lx2, ly2)
                if d < radius_m:
                    matched.append((from_n, to_n))
                if d < best_dist:
                    best_dist = d
                    best_edge = (from_n, to_n)

        if not matched and best_edge is not None:
            self._log.warning(
                "  No edge within %.0f m of (%.5f, %.5f) — "
                "snapping to nearest (%.0f m away): %s",
                radius_m, lon, lat, best_dist, best_edge)
            matched = [best_edge]

        # Deduplicate
        seen = set()
        result = []
        for e in matched:
            if e not in seen:
                seen.add(e)
                result.append(e)

        self._log.debug("edges_for_point(%.5f, %.5f, r=%.0f m) → %d edges",
                        lon, lat, radius_m, len(result))
        return result


# ---------------------------------------------------------------------------
# osmium helpers for DisruptionResolver
# ---------------------------------------------------------------------------

class _NodeCoordCollector(osmium.SimpleHandler):
    """Collect {node_id: (lon, lat)} from a PBF."""
    def __init__(self):
        super().__init__()
        self.coords: Dict[int, Tuple[float, float]] = {}

    def node(self, n):
        if n.location.valid():
            self.coords[n.id] = (n.location.lon, n.location.lat)


class _WayNodeCollector(osmium.SimpleHandler):
    """Collect {way_id: [node_id, ...]} for a specific set of way IDs."""
    def __init__(self, way_ids: set):
        super().__init__()
        self.way_ids = way_ids
        self.way_to_nodes: Dict[int, List[int]] = {}

    def way(self, w):
        if w.id in self.way_ids:
            self.way_to_nodes[w.id] = [n.ref for n in w.nodes]


# ---------------------------------------------------------------------------
# CLI (debug / inspection mode)
# ---------------------------------------------------------------------------

def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--edge-file", type=Path, default=DEFAULT_EDGE_FILE,
                   help="OSRM edge-lookup file from osrm-extract --generate-edge-lookup")
    p.add_argument("--stats", action="store_true",
                   help="Print index stats and exit")
    p.add_argument("--snap", nargs=2, type=float, metavar=("LON", "LAT"),
                   help="Snap a coordinate to nearest edge(s)")
    p.add_argument("--radius", type=float, default=100.0,
                   help="Buffer radius in metres for --snap (default: 100)")
    p.add_argument("--pbf", type=Path,
                   default=REPO_ROOT / "data" / "raw" / "ner_tagged.osm.pbf",
                   help="PBF for building DisruptionResolver geometry index")
    p.add_argument("--verbose", action="store_true")
    return p


def main() -> int:
    args = build_parser().parse_args()
    level = logging.DEBUG if args.verbose else logging.INFO
    logging.basicConfig(level=level,
                        format="%(asctime)s  %(levelname)-8s  %(name)s — %(message)s",
                        datefmt="%H:%M:%S", stream=sys.stdout, force=True)

    log.info("═" * 60)
    log.info("  NodeIdResolver / DisruptionResolver — debug mode")
    log.info("═" * 60)

    resolver = NodeIdResolver(log=log)
    if args.edge_file.exists():
        resolver.load(args.edge_file)
    else:
        log.warning("Edge file not found: %s", args.edge_file)
        log.warning("(Run osrm-extract first, or pass --edge-file)")

    if args.stats:
        log.info("Index stats:")
        log.info("  Ways indexed: %d", len(resolver))
        way_ids = list(resolver.all_way_ids())[:5]
        for wid in way_ids:
            edges = resolver.way_to_edges(wid)
            log.info("  way %d → %d edges: %s", wid, len(edges), edges[:3])

    if args.snap:
        lon, lat = args.snap
        log.info("Snapping (%.5f, %.5f) radius=%.0f m …", lon, lat, args.radius)
        if not args.pbf.exists():
            log.error("Need --pbf to build DisruptionResolver geometry index")
            return 1
        dr = DisruptionResolver(resolver, log=log)
        dr.build_index(args.pbf)
        edges = dr.edges_for_point(lon, lat, args.radius)
        log.info("Matched edges: %s", edges)

    return 0


if __name__ == "__main__":
    sys.exit(main())
