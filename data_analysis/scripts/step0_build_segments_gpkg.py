#!/usr/bin/env python3
"""
step0_build_segments_gpkg.py
======================
Builds ``segments.gpkg`` from a ``.osm.pbf`` following
``router/docs/gpkg_build_spec.md``.

Three layers
------------
  ways       — one row per OSM way passing ner_truck_profile.lua's filter
  way_nodes  — one row per (way_id, position): per-vertex OSM node IDs + coords
  segments   — intersection-to-intersection coarse segments, with directionality

WHY THIS EXISTS
---------------
OSRM >= 5.7 removed ``--generate-edge-lookup`` (the flag is accepted but
produces no output).  There is no OSRM-generated artifact mapping OSM way
IDs to graph-edge node pairs.  This script derives that mapping directly
from the PBF using the same boundary rules OSRM's extractor uses internally.

CROSS-CHECK RESULTS  (gpkg_build_spec.md section 0)
----------------------------------------------------
  1. segment-speed-file matches every consecutive OSM-node pair along a way's
     original geometry, not just NBG-edge boundary pairs.  **CONFIRMED** — OSRM
     retains internal node IDs and prorates updates across sub-segments.
  2. 3-col CSV updates both duration+weight; 4-col with rate sets weight
     independently.  **CONFIRMED** — documented OSRM behaviour.
  3. ner_truck_profile.lua's process_node is an empty no-op.  **CONFIRMED**.
     However, OSRM's extractor **DOES** force node splits at barrier=* /
     traffic_signals / stop / give_way / level_crossing regardless of profile
     behaviour (hardcoded in extractor_callbacks.hpp).  Tag-based splitting is
     therefore INCLUDED by default.
     Use ``--no-tag-splitting`` for strict spec-section-3 behaviour.
  4. Node splitting at endpoints + shared nodes.  **CONFIRMED**.
  5. Oneway handling matches ner_truck_profile.lua.  **CONFIRMED**.
  6. GDAL/OGR's OSM driver does NOT retain per-vertex OSM node IDs.
     **CONFIRMED** — this is why this script reads the PBF directly via
     pyosmium.

KNOWN FILTER GAPS  (carried from ner_truck_profile.lua — replicated faithfully)
--------------------------------------------------------------------------------
  - ``vehicle=no``, ``goods=no``, ``motorcar=no`` are NOT checked.
  - ``access:conditional`` tags are NOT checked.
  - Dimension limits on **nodes** (low bridges, bollards) are NOT checked.
  - ``living_street`` is listed in gpkg_build_spec.md section 2 but is NOT in
    the profile's ``HIGHWAY_SPEED`` table — excluded here (profile is
    authoritative).

Usage
-----
  python pipeline/build_segments_gpkg.py
  python pipeline/build_segments_gpkg.py --pbf data/raw/ner_tagged.osm.pbf -o data/derived/segments.gpkg
  python pipeline/build_segments_gpkg.py --no-tag-splitting

Requirements: osmium, shapely  (already in requirements.txt)
"""

from __future__ import annotations

import argparse
import datetime
import io
import logging
import re
import sqlite3
import struct
import sys
import time
import uuid
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

import osmium
from shapely.geometry import LineString

# ── Windows UTF-8 fix ───────────────────────────────────────────────────
if sys.platform == "win32" and hasattr(sys.stdout, "buffer"):
    sys.stdout = io.TextIOWrapper(
        sys.stdout.buffer, encoding="utf-8", line_buffering=True
    )

# ── Paths ───────────────────────────────────────────────────────────────
DATA_ANALYSIS_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = DATA_ANALYSIS_DIR.parent
DEFAULT_PBF = REPO_ROOT / "router" / "data" / "raw" / "ner_tagged.osm.pbf"
DEFAULT_OUTPUT = DATA_ANALYSIS_DIR / "data" / "derived" / "segments.gpkg"

log = logging.getLogger("build_gpkg")

# ═══════════════════════════════════════════════════════════════════════
# Constants — exact mirror of ner_truck_profile.lua
# ═══════════════════════════════════════════════════════════════════════

HIGHWAY_SPEED: Dict[str, int] = {
    "motorway": 80,   "motorway_link": 60,
    "trunk": 70,      "trunk_link": 50,
    "primary": 60,    "primary_link": 45,
    "secondary": 50,  "secondary_link": 40,
    "tertiary": 40,   "tertiary_link": 30,
    "unclassified": 25,
    "residential": 20,
    "service": 15,
    "track": 15,
    "road": 20,
    # NOTE: living_street is listed in gpkg_build_spec.md but is NOT in the
    # Lua profile's HIGHWAY_SPEED table.  Excluded — profile is authoritative.
}

TRUCK_LIMITS: Dict[str, float] = {
    "maxweight": 16.0,   # tonnes
    "maxheight": 3.8,    # metres
    "maxwidth": 2.5,     # metres
    "maxlength": 12.0,   # metres
}

ACCESS_FORBIDDEN    = frozenset({"no", "private", "customers"})
MOTOR_VEH_FORBIDDEN = frozenset({"no", "private"})
HGV_FORBIDDEN       = frozenset({"no", "prohibited"})

# Node tags that force a graph-edge split regardless of profile behaviour.
# Matches OSRM extractor's internal tag-based node-splitting behaviour.
SPLITTING_TAGS: Dict[str, Optional[Set[str]]] = {
    "highway": {"traffic_signals", "stop", "give_way", "mini_roundabout"},
    "railway": {"level_crossing"},
    "barrier": None,          # any value on this key forces a split
}

_NUM_RE = re.compile(r"^([\d.]+)")


# ═══════════════════════════════════════════════════════════════════════
# Way filter — exact replication of ner_truck_profile.lua process_way
# ═══════════════════════════════════════════════════════════════════════

def _parse_number(s: Optional[str]) -> Optional[float]:
    """Lenient number parser matching the Lua profile's ``parse_number()``."""
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        m = _NUM_RE.match(s)
        return float(m.group(1)) if m else None


def passes_profile_filter(tags: Dict[str, str]) -> bool:
    """Return True iff a way with *tags* would be accepted by the Lua profile."""
    hw = tags.get("highway")
    if not hw or hw not in HIGHWAY_SPEED:
        return False
    if tags.get("access", "") in ACCESS_FORBIDDEN:
        return False
    if tags.get("motor_vehicle", "") in MOTOR_VEH_FORBIDDEN:
        return False
    if tags.get("hgv", "") in HGV_FORBIDDEN:
        return False
    for tag_key, limit in TRUCK_LIMITS.items():
        val = _parse_number(tags.get(tag_key))
        if val is not None and val < limit:
            return False
    return True


def _normalize_oneway(tags: Dict[str, str]) -> str:
    """Normalize oneway tag to ``yes`` / ``no`` / ``-1``."""
    ow = tags.get("oneway", "")
    if ow in ("yes", "1", "true"):
        return "yes"
    if ow == "-1":
        return "-1"
    return "no"


# Unpaved surface tags that trigger the 0.6x speed penalty
# Exact mirror of ner_truck_profile.lua lines 158-162
_UNPAVED_SURFACES = frozenset({"unpaved", "dirt", "gravel", "grass", "sand"})


def _compute_base_speed(tags: Dict[str, str]) -> float:
    """
    Compute base speed in km/h for a way, mirroring ner_truck_profile.lua
    process_way() lines 151-165 exactly:
      1. Start from HIGHWAY_SPEED[highway]
      2. Cap at maxspeed tag if present and lower
      3. Apply 0.6x penalty for unpaved surfaces
    """
    highway    = tags.get("highway", "")
    speed: float = float(HIGHWAY_SPEED.get(highway, 20))
    maxspeed   = _parse_number(tags.get("maxspeed"))
    if maxspeed is not None and maxspeed < speed:
        speed = maxspeed
    if tags.get("surface", "").lower() in _UNPAVED_SURFACES:
        speed *= 0.6
    return round(max(1.0, speed), 3)


# ═══════════════════════════════════════════════════════════════════════
# GeoPackage binary geometry encoding
# ═══════════════════════════════════════════════════════════════════════

def _gpkg_blob(geom: LineString, srs_id: int = 4326) -> bytes:
    """Wrap a Shapely geometry in a GeoPackage Binary header (no envelope).

    Layout: magic(2) + version(1) + flags(1) + srs_id(4 LE) + WKB(LE).
    Byte order of srs_id matches the WKB's (little-endian).
    """
    wkb = geom.wkb                         # Shapely default: little-endian
    # flags 0x00: standard binary, no envelope, non-empty
    return b"GP\x00\x00" + struct.pack("<i", srs_id) + wkb


# ═══════════════════════════════════════════════════════════════════════
# GeoPackage schema initialisation
# ═══════════════════════════════════════════════════════════════════════

_WGS84_WKT = (
    'GEOGCS["WGS 84",DATUM["WGS_1984",'
    'SPHEROID["WGS 84",6378137,298.257223563]],'
    'PRIMEM["Greenwich",0],'
    'UNIT["degree",0.0174532925199433]]'
)


def _init_gpkg_metadata(db: sqlite3.Connection) -> None:
    """Create the required GeoPackage metadata tables (SRS, contents, geometry_columns)."""
    db.execute("PRAGMA application_id = 1196444487")   # 0x47504B47 = 'GPKG'
    db.execute("PRAGMA user_version = 10301")           # GeoPackage 1.3.1

    db.executescript("""
        CREATE TABLE gpkg_spatial_ref_sys (
            srs_name                 TEXT    NOT NULL,
            srs_id                   INTEGER NOT NULL PRIMARY KEY,
            organization             TEXT    NOT NULL,
            organization_coordsys_id INTEGER NOT NULL,
            definition               TEXT    NOT NULL,
            description              TEXT
        );

        CREATE TABLE gpkg_contents (
            table_name  TEXT NOT NULL PRIMARY KEY,
            data_type   TEXT NOT NULL DEFAULT '',
            identifier  TEXT UNIQUE,
            description TEXT DEFAULT '',
            last_change DATETIME NOT NULL
                        DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
            min_x DOUBLE, min_y DOUBLE,
            max_x DOUBLE, max_y DOUBLE,
            srs_id INTEGER,
            CONSTRAINT fk_gc_srs FOREIGN KEY (srs_id)
                REFERENCES gpkg_spatial_ref_sys(srs_id)
        );

        CREATE TABLE gpkg_geometry_columns (
            table_name         TEXT    NOT NULL,
            column_name        TEXT    NOT NULL,
            geometry_type_name TEXT    NOT NULL,
            srs_id             INTEGER NOT NULL,
            z                  TINYINT NOT NULL,
            m                  TINYINT NOT NULL,
            CONSTRAINT pk_gc     PRIMARY KEY (table_name, column_name),
            CONSTRAINT fk_gc_tn  FOREIGN KEY (table_name)
                REFERENCES gpkg_contents(table_name),
            CONSTRAINT fk_gc_srs FOREIGN KEY (srs_id)
                REFERENCES gpkg_spatial_ref_sys(srs_id)
        );
    """)

    # Required SRS rows
    for row in [
        ("WGS 84",                4326, "EPSG", 4326, _WGS84_WKT,  "WGS 84 geodetic"),
        ("Undefined cartesian",     -1, "NONE",   -1, "undefined", "undefined cartesian"),
        ("Undefined geographic",     0, "NONE",    0, "undefined", "undefined geographic"),
    ]:
        db.execute("INSERT INTO gpkg_spatial_ref_sys VALUES (?,?,?,?,?,?)", row)


def _create_data_tables(db: sqlite3.Connection) -> None:
    """Create the three data-layer tables."""
    db.executescript("""
        -- ── ways: one row per filtered OSM way ──
        CREATE TABLE ways (
            way_id                INTEGER PRIMARY KEY,
            highway               TEXT    NOT NULL,
            name                  TEXT,
            oneway                TEXT    NOT NULL,
            access                TEXT,
            motor_vehicle         TEXT,
            hgv                   TEXT,
            maxweight             TEXT,
            maxheight             TEXT,
            maxwidth              TEXT,
            maxlength             TEXT,
            surface               TEXT,
            maxspeed              TEXT,
            passes_profile_filter BOOLEAN NOT NULL DEFAULT 1,
            geometry              BLOB
        );

        -- ── way_nodes: per-vertex node IDs + coordinates ──
        CREATE TABLE way_nodes (
            way_id      INTEGER NOT NULL,
            position    INTEGER NOT NULL,
            node_id     INTEGER NOT NULL,
            lon         REAL    NOT NULL,
            lat         REAL    NOT NULL,
            ref_count   INTEGER NOT NULL,
            is_boundary BOOLEAN NOT NULL,
            PRIMARY KEY (way_id, position),
            FOREIGN KEY (way_id) REFERENCES ways(way_id)
        );

        -- ── segments: intersection-to-intersection, directional ──
        CREATE TABLE segments (
            segment_id          TEXT    PRIMARY KEY,
            way_id              INTEGER NOT NULL,
            from_node_id        INTEGER NOT NULL,
            to_node_id          INTEGER NOT NULL,
            from_position       INTEGER NOT NULL,
            to_position         INTEGER NOT NULL,
            direction           TEXT    NOT NULL
                                CHECK (direction IN ('forward','backward')),
            accessibility_state BOOLEAN NOT NULL DEFAULT 1,
            base_speed          REAL    NOT NULL DEFAULT 20.0,
            geometry            BLOB,
            FOREIGN KEY (way_id) REFERENCES ways(way_id)
        );
    """)


def _register_layers(db: sqlite3.Connection,
                     bounds: Tuple[float, float, float, float]) -> None:
    """Register layers in gpkg_contents and gpkg_geometry_columns."""
    now = datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S.000Z")
    mnx, mny, mxx, mxy = bounds

    # ways — features layer (has geometry)
    db.execute(
        "INSERT INTO gpkg_contents VALUES (?,?,?,?,?,?,?,?,?,?)",
        ("ways", "features", "ways",
         "Filtered OSM ways matching ner_truck_profile.lua",
         now, mnx, mny, mxx, mxy, 4326),
    )
    db.execute(
        "INSERT INTO gpkg_geometry_columns VALUES (?,?,?,?,?,?)",
        ("ways", "geometry", "LINESTRING", 4326, 0, 0),
    )

    # way_nodes — attributes layer (lon/lat as REAL columns, no geometry)
    db.execute(
        "INSERT INTO gpkg_contents VALUES (?,?,?,?,?,?,?,?,?,?)",
        ("way_nodes", "attributes", "way_nodes",
         "Per-vertex OSM node IDs and coordinates for filtered ways",
         now, None, None, None, None, None),
    )

    # segments — features layer (has geometry)
    db.execute(
        "INSERT INTO gpkg_contents VALUES (?,?,?,?,?,?,?,?,?,?)",
        ("segments", "features", "segments",
         "Intersection-to-intersection segments with directionality",
         now, mnx, mny, mxx, mxy, 4326),
    )
    db.execute(
        "INSERT INTO gpkg_geometry_columns VALUES (?,?,?,?,?,?)",
        ("segments", "geometry", "LINESTRING", 4326, 0, 0),
    )


def _create_indexes(db: sqlite3.Connection) -> None:
    """Create non-spatial indexes for common query patterns."""
    log.info("  Creating indexes …")
    db.execute("CREATE INDEX idx_wn_way   ON way_nodes(way_id)")
    db.execute("CREATE INDEX idx_wn_node  ON way_nodes(node_id)")
    db.execute("CREATE INDEX idx_wn_bnd   ON way_nodes(is_boundary)"
               " WHERE is_boundary = 1")
    db.execute("CREATE INDEX idx_seg_way  ON segments(way_id)")
    db.execute("CREATE INDEX idx_seg_fn   ON segments(from_node_id)")
    db.execute("CREATE INDEX idx_seg_tn   ON segments(to_node_id)")
    db.execute("CREATE INDEX idx_seg_dir  ON segments(direction)")
    db.execute("CREATE INDEX idx_seg_acc  ON segments(accessibility_state)")


# ═══════════════════════════════════════════════════════════════════════
# PBF processing — two passes
# ═══════════════════════════════════════════════════════════════════════

class _Pass1(osmium.SimpleHandler):
    """Pass 1 (no locations): identify filtered ways, count node refs
    across *filtered* ways only, collect splitting-relevant node tags."""

    def __init__(self, include_tag_splitting: bool):
        super().__init__()
        self.include_tag_splitting = include_tag_splitting
        self.filtered_way_ids: Set[int] = set()
        self.endpoints: Set[int] = set()
        # ref_count across *filtered* ways only (spec section 3)
        self.filtered_ref_count: Dict[int, int] = {}
        self.node_split_tags: Dict[int, Dict[str, str]] = {}
        self._n_ways_total = 0

    def node(self, n):
        if not self.include_tag_splitting:
            return
        for tag_key in SPLITTING_TAGS:
            if n.tags.get(tag_key) is not None:
                self.node_split_tags[n.id] = {t.k: t.v for t in n.tags}
                break

    def way(self, w):
        self._n_ways_total += 1
        # Quick reject on highway tag before building full dict
        hw = w.tags.get("highway")
        if hw is None or hw not in HIGHWAY_SPEED:
            return
        tags = {t.k: t.v for t in w.tags}
        if not passes_profile_filter(tags):
            return
        nodes = w.nodes
        if len(nodes) < 2:
            return
        self.filtered_way_ids.add(w.id)
        self.endpoints.add(nodes[0].ref)
        self.endpoints.add(nodes[-1].ref)
        for nd in nodes:
            self.filtered_ref_count[nd.ref] = \
                self.filtered_ref_count.get(nd.ref, 0) + 1


def _compute_boundaries(p1: _Pass1) -> Set[int]:
    """Derive the set of boundary (graph-edge split) node IDs."""
    boundaries: Set[int] = set(p1.endpoints)

    # Nodes shared by > 1 filtered way = intersections
    boundaries |= {
        nid for nid, cnt in p1.filtered_ref_count.items() if cnt > 1
    }

    # Tag-based splits (cross-check claim 3 → OSRM forces these)
    if p1.include_tag_splitting:
        for nid, tags in p1.node_split_tags.items():
            for tag_key, split_vals in SPLITTING_TAGS.items():
                if tag_key in tags:
                    if split_vals is None or tags[tag_key] in split_vals:
                        boundaries.add(nid)
                        break
    return boundaries


class _Pass2(osmium.SimpleHandler):
    """Pass 2 (with locations): build ways, way_nodes, and segments rows."""

    FLUSH_SIZE = 5000

    def __init__(self, filtered_ids: Set[int], boundary_nodes: Set[int],
                 ref_count: Dict[int, int], db: sqlite3.Connection):
        super().__init__()
        self.filtered_ids   = filtered_ids
        self.boundary_nodes = boundary_nodes
        self.ref_count      = ref_count
        self.db             = db
        # Batched-insert buffers
        self._ways_buf: List[Tuple] = []
        self._wn_buf:   List[Tuple] = []
        self._seg_buf:  List[Tuple] = []
        # Bounding box
        self.min_x =  float("inf")
        self.min_y =  float("inf")
        self.max_x = -float("inf")
        self.max_y = -float("inf")
        # Counters
        self._n_ok = 0
        self._n_bad_loc = 0

    # ── per-way callback ──────────────────────────────────────────────

    def way(self, w):
        if w.id not in self.filtered_ids:
            return

        tags  = {t.k: t.v for t in w.tags}
        nodes = w.nodes
        if len(nodes) < 2:
            return

        # Collect node data with coordinates
        node_data: List[Tuple[int, float, float]] = []
        for nd in nodes:
            try:
                lon, lat = nd.lon, nd.lat
            except osmium.InvalidLocationError:
                self._n_bad_loc += 1
                return                    # skip way if any node is unresolvable
            node_data.append((nd.ref, lon, lat))

        # Track bounds
        for _, lon, lat in node_data:
            if lon < self.min_x: self.min_x = lon
            if lat < self.min_y: self.min_y = lat
            if lon > self.max_x: self.max_x = lon
            if lat > self.max_y: self.max_y = lat

        # ── ways row ─────────────────────────────────────────────────
        coords   = [(nd[1], nd[2]) for nd in node_data]
        way_geom = LineString(coords)
        ow       = _normalize_oneway(tags)

        self._ways_buf.append((
            w.id,
            tags.get("highway", ""),
            tags.get("name"),
            ow,
            tags.get("access"),
            tags.get("motor_vehicle"),
            tags.get("hgv"),
            tags.get("maxweight"),
            tags.get("maxheight"),
            tags.get("maxwidth"),
            tags.get("maxlength"),
            tags.get("surface"),
            tags.get("maxspeed"),
            1,                                  # passes_profile_filter
            _gpkg_blob(way_geom),
        ))

        # ── way_nodes rows ───────────────────────────────────────────
        for pos, (nid, lon, lat) in enumerate(node_data):
            is_b = 1 if nid in self.boundary_nodes else 0
            rc   = self.ref_count.get(nid, 0)
            self._wn_buf.append((w.id, pos, nid, lon, lat, rc, is_b))

        # ── segments rows ────────────────────────────────────────────
        bdry_pos = [
            i for i, (nid, _, _) in enumerate(node_data)
            if nid in self.boundary_nodes
        ]

        for j in range(len(bdry_pos) - 1):
            fp = bdry_pos[j]               # from position (in way_nodes)
            tp = bdry_pos[j + 1]           # to   position
            fn = node_data[fp][0]          # from node_id
            tn = node_data[tp][0]          # to   node_id

            seg_coords = [
                (node_data[k][1], node_data[k][2])
                for k in range(fp, tp + 1)
            ]
            if len(seg_coords) < 2:
                continue

            base_speed = _compute_base_speed(tags)

            # Forward  (unless oneway == -1)
            if ow != "-1":
                fwd = LineString(seg_coords)
                self._seg_buf.append((
                    str(uuid.uuid4()), w.id, fn, tn, fp, tp,
                    "forward", 1, base_speed, _gpkg_blob(fwd),
                ))

            # Backward (unless oneway == yes)
            if ow != "yes":
                bwd = LineString(seg_coords[::-1])
                self._seg_buf.append((
                    str(uuid.uuid4()), w.id, tn, fn, tp, fp,
                    "backward", 1, base_speed, _gpkg_blob(bwd),
                ))

        self._n_ok += 1
        if len(self._ways_buf) >= self.FLUSH_SIZE:
            self._flush()

    # ── flushing ──────────────────────────────────────────────────────

    def _flush(self) -> None:
        if self._ways_buf:
            self.db.executemany(
                "INSERT INTO ways VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                self._ways_buf)
            self._ways_buf.clear()
        if self._wn_buf:
            self.db.executemany(
                "INSERT INTO way_nodes VALUES (?,?,?,?,?,?,?)",
                self._wn_buf)
            self._wn_buf.clear()
        if self._seg_buf:
            self.db.executemany(
                "INSERT INTO segments VALUES (?,?,?,?,?,?,?,?,?,?)",
                self._seg_buf)
            self._seg_buf.clear()
        self.db.commit()

    def flush_remaining(self) -> None:
        self._flush()

    def bounds(self) -> Tuple[float, float, float, float]:
        return (self.min_x, self.min_y, self.max_x, self.max_y)


# ═══════════════════════════════════════════════════════════════════════
# Main build function
# ═══════════════════════════════════════════════════════════════════════

def build_gpkg(pbf_path: Path, output_path: Path,
               include_tag_splitting: bool = True) -> Path:
    """Build ``segments.gpkg`` from the given PBF file.

    Returns the output path on success.
    """
    if not pbf_path.exists():
        raise FileNotFoundError(f"PBF not found: {pbf_path}")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    if output_path.exists():
        output_path.unlink()
        log.info("Removed existing %s", output_path.name)

    log.info("=" * 64)
    log.info("  build_segments_gpkg.py")
    log.info("  PBF:    %s", pbf_path)
    log.info("  Output: %s", output_path)
    log.info("  Tag-based node splitting: %s",
             "ON (matches OSRM extractor)" if include_tag_splitting
             else "OFF (strict spec section 3)")
    log.info("=" * 64)

    # ── Pass 1 ────────────────────────────────────────────────────────
    log.info("-- Pass 1/2: filtering ways, counting node refs --")
    t0 = time.time()
    p1 = _Pass1(include_tag_splitting)
    p1.apply_file(str(pbf_path), locations=False)
    dt1 = time.time() - t0

    log.info("  Total OSM ways scanned:  %d", p1._n_ways_total)
    log.info("  Ways passing filter:     %d", len(p1.filtered_way_ids))
    log.info("  Unique node refs:        %d", len(p1.filtered_ref_count))
    log.info("  Endpoint nodes:          %d", len(p1.endpoints))
    if include_tag_splitting:
        log.info("  Nodes with split tags:   %d", len(p1.node_split_tags))
    log.info("  Pass 1 time:             %.1f s", dt1)

    if not p1.filtered_way_ids:
        raise RuntimeError(
            "Zero ways passed the profile filter — check the PBF and the "
            "HIGHWAY_SPEED / access / dimension constants."
        )

    # ── Compute boundaries ────────────────────────────────────────────
    boundary_nodes = _compute_boundaries(p1)
    log.info("  Boundary nodes (total):  %d", len(boundary_nodes))

    # ── Initialise GeoPackage ─────────────────────────────────────────
    log.info("-- Initialising GeoPackage --")
    db = sqlite3.connect(str(output_path))
    db.execute("PRAGMA journal_mode = WAL")
    db.execute("PRAGMA synchronous  = NORMAL")
    db.execute("PRAGMA cache_size   = -64000")   # 64 MB page cache
    _init_gpkg_metadata(db)
    _create_data_tables(db)
    db.commit()

    # ── Pass 2 ────────────────────────────────────────────────────────
    log.info("-- Pass 2/2: building layers (locations=True) --")
    t1 = time.time()
    p2 = _Pass2(p1.filtered_way_ids, boundary_nodes,
                p1.filtered_ref_count, db)
    p2.apply_file(str(pbf_path), locations=True)
    p2.flush_remaining()
    dt2 = time.time() - t1

    log.info("  Ways written:            %d", p2._n_ok)
    if p2._n_bad_loc:
        log.warning("  Ways skipped (bad loc):  %d", p2._n_bad_loc)
    log.info("  Pass 2 time:             %.1f s", dt2)

    # ── Register layers + build indexes ───────────────────────────────
    bounds = p2.bounds()
    log.info("  Bounds: lon [%.4f .. %.4f]  lat [%.4f .. %.4f]",
             bounds[0], bounds[2], bounds[1], bounds[3])
    _register_layers(db, bounds)
    _create_indexes(db)
    db.commit()

    # ── Summary ───────────────────────────────────────────────────────
    n_ways = db.execute("SELECT COUNT(*) FROM ways").fetchone()[0]
    n_wn   = db.execute("SELECT COUNT(*) FROM way_nodes").fetchone()[0]
    n_seg  = db.execute("SELECT COUNT(*) FROM segments").fetchone()[0]
    n_fwd  = db.execute(
        "SELECT COUNT(*) FROM segments WHERE direction='forward'"
    ).fetchone()[0]
    n_bwd  = db.execute(
        "SELECT COUNT(*) FROM segments WHERE direction='backward'"
    ).fetchone()[0]

    db.execute("PRAGMA journal_mode = DELETE")   # compact for distribution
    db.execute("VACUUM")
    db.close()

    file_mb = output_path.stat().st_size / (1024 * 1024)

    log.info("=" * 64)
    log.info("  BUILD COMPLETE")
    log.info("  ways:       %8d", n_ways)
    log.info("  way_nodes:  %8d", n_wn)
    log.info("  segments:   %8d  (fwd %d  /  bwd %d)", n_seg, n_fwd, n_bwd)
    log.info("  File size:  %8.1f MB", file_mb)
    log.info("  Total time: %8.1f s", dt1 + dt2)
    log.info("  Output:     %s", output_path)
    log.info("=" * 64)

    return output_path


# ═══════════════════════════════════════════════════════════════════════
# CLI
# ═══════════════════════════════════════════════════════════════════════

def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Build segments.gpkg from NER .osm.pbf "
                    "per gpkg_build_spec.md",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    p.add_argument(
        "--pbf", type=Path, default=DEFAULT_PBF,
        help="Input .osm.pbf  (default: %(default)s)",
    )
    p.add_argument(
        "-o", "--output", type=Path, default=DEFAULT_OUTPUT,
        help="Output .gpkg path  (default: %(default)s)",
    )
    p.add_argument(
        "--no-tag-splitting", action="store_true",
        help="Disable tag-based node splitting "
             "(strict gpkg_build_spec.md section 3 — ignore OSRM's "
             "hardcoded barrier/traffic-signal splits)",
    )
    p.add_argument("--verbose", action="store_true",
                   help="Enable DEBUG-level logging")
    return p


def main() -> int:
    args = _build_parser().parse_args()
    level = logging.DEBUG if args.verbose else logging.INFO
    logging.basicConfig(
        level=level,
        format="%(asctime)s  %(levelname)-8s  %(name)s - %(message)s",
        datefmt="%H:%M:%S",
        stream=sys.stdout,
        force=True,
    )
    try:
        build_gpkg(args.pbf, args.output,
                   include_tag_splitting=not args.no_tag_splitting)
    except Exception:
        log.exception("Build failed")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
