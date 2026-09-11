#!/usr/bin/env python3
"""
node_id_resolver.py
===================
Two utilities that translate between OSM way IDs / geographic coordinates
and real OSRM node-based-graph edge (from_node, to_node) pairs — both IDs
are plain OSM node IDs, the identifier format OSRM's segment-speed-file /
segment-weight-file CSV requires.

NOTE: --generate-edge-lookup is a no-op as of OSRM 5.7+ and produces no
file. There is no OSRM-generated artifact that maps way_id to node_id —
that mapping is derived here directly from the .osm.pbf, before OSRM ever
runs, using the same boundary rule OSRM's own extraction uses internally:
a node is a real graph edge boundary if it's shared by more than one way,
is a way's own endpoint, or carries a tag that forces per-node behavior
(traffic signals, stop/give-way, level crossing, barrier).

Classes
-------
NodeIdResolver
    Reads the .osm.pbf directly (two passes) and builds a
    way_id → [(from_node, to_node), ...] index, plus exact per-edge
    geometry. Also exposes expand_way_scores() for bulk way-keyed updates.

DisruptionResolver
    Builds an R-tree spatial index over the exact per-edge geometries
    NodeIdResolver already derived, and snaps an incoming disruption
    coordinate (lon, lat) to the specific graph edge(s) it falls on — with
    an optional buffer radius so a report covering a stretch of road
    affects all edges within that stretch.

Usage
-----
  from pipeline.node_id_resolver import NodeIdResolver, DisruptionResolver

  resolver = NodeIdResolver("data/raw/ner_tagged.osm.pbf")
  edge_map = resolver.expand_way_scores({12345678: 0.72, ...})
  # → {(from_node, to_node): 0.72, ...}

  d_resolver = DisruptionResolver(resolver)
  d_resolver.build_index()
  edges = d_resolver.edges_for_point(lon=93.12, lat=24.81, radius_m=200)

Debug
-----
  python pipeline/node_id_resolver.py --edge-file data/raw/ner_tagged.osm.pbf --stats
  python pipeline/node_id_resolver.py --edge-file data/raw/ner_tagged.osm.pbf --snap 93.12 24.81 --radius 200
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
# NOTE: despite the name (kept for call-site compatibility), this now points
# at the OSM PBF, not an OSRM-generated file — no such file is ever produced.
DEFAULT_EDGE_FILE = REPO_ROOT / "data" / "raw" / "ner_tagged.osm.pbf"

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

# NodeIdResolver derives (from_node, to_node) OSM-node-ID pairs directly
# from the .osm.pbf. A node is a real edge boundary if it's referenced by
# more than one way (an intersection), is a way's own first/last node (an
# endpoint), or carries a tag that forces per-node routing behavior
# (traffic signals, stop/give-way, level crossing, barrier). Everything
# else is a shape-tracing point folded into edge geometry, not a boundary.
SPLITTING_TAGS = {
    "highway": {"traffic_signals", "stop", "give_way", "mini_roundabout"},
    "railway": {"level_crossing"},
    "barrier": None,  # None = any value on this key splits (gate, bollard, lift_gate, etc.)
}


class _NodeRefCounter(osmium.SimpleHandler):
    """Pass 1: count how many ways reference each node — a node referenced
    by more than one way is a real intersection and therefore a graph
    edge boundary. Also captures tags for the (small) subset of nodes that
    carry a splitting-relevant tag (traffic signals, stop, barrier, ...) —
    way.nodes only exposes lightweight NodeRefs with no .tags, so tags must
    be read here, from the full Node objects the node() callback receives.
    PBF files are node-ordered before ways, so this tag map is fully built
    by the time way() (in the second pass) runs."""

    def __init__(self):
        super().__init__()
        self.ref_count: Dict[int, int] = {}
        self.node_tags: Dict[int, Dict[str, str]] = {}

    def node(self, n):
        for tag_key in SPLITTING_TAGS:
            if tag_key in n.tags:
                self.node_tags[n.id] = {t.k: t.v for t in n.tags}
                break

    def way(self, w):
        for n in w.nodes:
            self.ref_count[n.ref] = self.ref_count.get(n.ref, 0) + 1

class NodeIdResolver:
    """
    Derives real OSRM graph-edge boundaries directly from the .osm.pbf.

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
        # (from_node, to_node) → exact [(lon, lat), ...] geometry between them
        self._edge_geometry: Dict[Tuple[int, int], List[Tuple[float, float]]] = {}
        if edge_file is not None:
            self.load(edge_file)

    # ---- Loading ----

    def _is_boundary(self, node, ref_count: Dict[int, int],
                      node_tags: Dict[int, Dict[str, str]],
                      is_endpoint: bool) -> bool:
        if is_endpoint:
            return True
        if ref_count.get(node.ref, 0) > 1:
            return True
        tags = node_tags.get(node.ref)
        if tags:
            for tag_key, split_values in SPLITTING_TAGS.items():
                if tag_key in tags:
                    if split_values is None or tags[tag_key] in split_values:
                        return True
        return False

    def load(self, edge_file: Path) -> None:
        """Build the index from the .osm.pbf at *edge_file* (kept as the
        parameter name for call-site compatibility — it is a PBF path)."""
        self._log.info("━━━ NodeIdResolver: building from PBF ━━━")
        self._log.info("  File: %s", edge_file)
        if not Path(edge_file).exists():
            raise FileNotFoundError(
                f"PBF not found: {edge_file}\n"
                "Pass the path to your .osm.pbf — no OSRM-generated file is needed."
            )

        t0 = time.time()
        counter = _NodeRefCounter()
        counter.apply_file(str(edge_file), locations=False)
        self._log.info("  Pass 1/2 — tallied refs for %d nodes  (%.1f s)",
                       len(counter.ref_count), time.time() - t0)

        class _EdgeBuilder(osmium.SimpleHandler):
            def __init__(inner_self):
                super().__init__()

            def way(inner_self, w):
                nodes = w.nodes
                if len(nodes) < 2:
                    return
                current_coords = [(nodes[0].lon, nodes[0].lat)]
                from_node = nodes[0].ref
                for i in range(1, len(nodes)):
                    n = nodes[i]
                    current_coords.append((n.lon, n.lat))
                    is_endpoint = i == len(nodes) - 1
                    if self._is_boundary(n, counter.ref_count, counter.node_tags, is_endpoint):
                        to_node = n.ref
                        self._way_edges.setdefault(w.id, []).append((from_node, to_node))
                        self._edge_geometry[(from_node, to_node)] = current_coords
                        from_node = to_node
                        current_coords = [(n.lon, n.lat)]

        t0 = time.time()
        _EdgeBuilder().apply_file(str(edge_file), locations=True)
        n_ways = len(self._way_edges)
        n_edges = sum(len(v) for v in self._way_edges.values())
        self._log.info("  Pass 2/2 — %d ways → %d edges  (%.1f s)",
                       n_ways, n_edges, time.time() - t0)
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

    def build_index(self, pbf_path: Optional[Path] = None) -> None:
        """
        Build the R-tree from NodeIdResolver's already-derived edge geometry.

        *pbf_path* is accepted (and, if given, checked for existence) only
        for call-site compatibility with earlier code that expected a
        second PBF pass here — it is not re-parsed. NodeIdResolver already
        captured exact per-edge geometry from its own PBF pass, and that is
        the only source of truth this method needs.
        """
        self._log.info("━━━ DisruptionResolver: building spatial index ━━━")
        if pbf_path is not None and not Path(pbf_path).exists():
            self._log.warning("  pbf_path %s not found (unused for indexing, "
                              "geometry comes from the resolver)", pbf_path)

        t0 = time.time()
        idx = rtree_index.Index() if _RTREE_AVAILABLE else None
        edge_list = []
        i = 0
        for edge, coords in self._resolver._edge_geometry.items():
            if len(coords) < 2:
                continue
            from_n, to_n = edge
            lons = [c[0] for c in coords]
            lats = [c[1] for c in coords]
            edge_list.append((from_n, to_n, coords))
            if idx is not None:
                idx.insert(i, (min(lons), min(lats), max(lons), max(lats)))
            i += 1

        self._edges = edge_list
        self._rtree = idx
        self._built = True

        self._log.info("  ✓ R-tree built: %d real edges indexed  (%.1f s)",
                       len(edge_list), time.time() - t0)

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

# ---------------------------------------------------------------------------
# CLI (debug / inspection mode)
# ---------------------------------------------------------------------------

def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--edge-file", type=Path, default=DEFAULT_EDGE_FILE,
                   help="Path to the .osm.pbf (name kept for compatibility; "
                        "no OSRM-generated edge-lookup file exists)")
    p.add_argument("--stats", action="store_true",
                   help="Print index stats and exit")
    p.add_argument("--snap", nargs=2, type=float, metavar=("LON", "LAT"),
                   help="Snap a coordinate to nearest edge(s)")
    p.add_argument("--radius", type=float, default=100.0,
                   help="Buffer radius in metres for --snap (default: 100)")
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
        log.warning("PBF not found: %s", args.edge_file)
        log.warning("(Pass --edge-file pointing at your .osm.pbf)")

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
        dr = DisruptionResolver(resolver, log=log)
        dr.build_index()
        edges = dr.edges_for_point(lon, lat, args.radius)
        log.info("Matched edges: %s", edges)

    return 0


if __name__ == "__main__":
    sys.exit(main())