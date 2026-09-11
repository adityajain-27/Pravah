"""
api/routes/route.py
===================
/route endpoint — proxies OSRM's route service and annotates the response
with risk metadata per route leg.

OSRM route request example:
  GET /route/v1/driving/{lon1},{lat1};{lon2},{lat2}?overview=full&geometries=geojson&steps=true

Our endpoint adds a top-level "risk_summary" to each route in the response:
  {
    "risk_summary": {
      "max_risk_score": 0.72,
      "high_risk_segments": 3,
      "medium_risk_segments": 5,
      "risk_label": "HIGH"
    }
  }

The risk scores come from data/derived/risk_scores.csv loaded at startup.
They're keyed on OSRM way IDs extracted from the route annotations.
"""

from __future__ import annotations

import os
import pickle
import sqlite3
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import httpx
import pandas as pd
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import JSONResponse

router = APIRouter(tags=["routing"])

OSRM_URL = os.getenv("OSRM_URL", "http://localhost:5000")
REPO_ROOT = Path(__file__).resolve().parent.parent.parent

# ---------------------------------------------------------------------------
# Load risk scores + node-pair -> way_id lookup at startup
# ---------------------------------------------------------------------------

_risk_scores: Dict[int, float] = {}
_edge_to_way: Dict[Tuple[int, int], int] = {}


def _load_risk_scores() -> Dict[int, float]:
    csv_path = REPO_ROOT / "data" / "derived" / "risk_scores.csv"
    if not csv_path.exists():
        return {}
    try:
        df = pd.read_csv(csv_path, dtype={"way_id": int, "risk_score": float})
        return dict(zip(df["way_id"], df["risk_score"]))
    except Exception:
        return {}


def _load_edge_to_way() -> Dict[Tuple[int, int], int]:
    """
    Build a (from_node_id, to_node_id) -> way_id lookup in both directions
    so risk scores can be annotated on OSRM route responses.

    Source priority:
      1. data/derived/edge_to_way.pkl  — pre-built pickle (fastest startup)
      2. data/derived/segments.gpkg   — GeoPackage built by build_segments_gpkg.py;
                                        contains from_node_id, to_node_id, way_id
                                        for every routable segment.

    No PBF parsing needed — the GeoPackage already has the exact
    (from_node, to_node) pairs that OSRM uses internally.
    """
    # ── 1. Try pre-built pickle ──────────────────────────────────────────
    pickle_path = REPO_ROOT / "data" / "derived" / "edge_to_way.pkl"
    if pickle_path.exists():
        try:
            with open(pickle_path, "rb") as f:
                return pickle.load(f)
        except Exception:
            pass

    # ── 2. Build from segments.gpkg (SQLite/GeoPackage) ─────────────────
    gpkg_path = REPO_ROOT / "data" / "derived" / "segments.gpkg"
    if not gpkg_path.exists():
        return {}
    try:
        edge_to_way: Dict[Tuple[int, int], int] = {}
        con = sqlite3.connect(str(gpkg_path))
        cur = con.execute(
            "SELECT from_node_id, to_node_id, way_id FROM segments"
        )
        for from_node, to_node, way_id in cur:
            edge_to_way[(int(from_node), int(to_node))] = int(way_id)
            edge_to_way[(int(to_node), int(from_node))] = int(way_id)
        con.close()
        return edge_to_way
    except Exception:
        return {}



# Loaded once on first request (lazy) — avoids startup crash if data not yet built
_loaded = False


def get_risk_scores() -> Dict[int, float]:
    global _risk_scores, _edge_to_way, _loaded
    if not _loaded:
        _risk_scores = _load_risk_scores()
        _edge_to_way = _load_edge_to_way()
        _loaded = True
    return _risk_scores


def get_edge_to_way() -> Dict[Tuple[int, int], int]:
    global _edge_to_way, _loaded
    if not _loaded:
        get_risk_scores()
    return _edge_to_way


# ---------------------------------------------------------------------------
# Risk annotation helpers
# ---------------------------------------------------------------------------

def _annotate_risk(osrm_response: dict) -> dict:
    """
    Walk the OSRM route response and inject risk_summary into each route.

    OSRM's annotation gives a `nodes` list (the OSM node IDs traversed),
    not way IDs directly. We resolve each consecutive node pair to the OSM
    way it belongs to via the edge_to_way index (built from the .osm.pbf by
    NodeIdResolver), then look up that way's risk score.
    """
    scores = get_risk_scores()
    edge_to_way = get_edge_to_way()
    routes = osrm_response.get("routes", [])

    for route in routes:
        way_scores: List[float] = []
        for leg in route.get("legs", []):
            annotation = leg.get("annotation", {})
            nodes = annotation.get("nodes", [])
            for i in range(len(nodes) - 1):
                way_id = edge_to_way.get((nodes[i], nodes[i + 1]))
                if way_id is None:
                    continue
                s = scores.get(way_id)
                if s is not None:
                    way_scores.append(s)

        if way_scores:
            max_risk  = max(way_scores)
            high_ct   = sum(1 for s in way_scores if s >= 0.6)
            medium_ct = sum(1 for s in way_scores if 0.4 <= s < 0.6)

            if max_risk >= 0.7:
                label = "HIGH"
            elif max_risk >= 0.4:
                label = "MEDIUM"
            else:
                label = "LOW"
        else:
            max_risk  = None
            high_ct   = 0
            medium_ct = 0
            label     = "UNKNOWN"

        route["risk_summary"] = {
            "max_risk_score":      round(max_risk, 3) if max_risk is not None else None,
            "high_risk_segments":  high_ct,
            "medium_risk_segments": medium_ct,
            "risk_label":          label,
            "scored_segments":     len(way_scores),
        }

    return osrm_response


# ---------------------------------------------------------------------------
# Route endpoint
# ---------------------------------------------------------------------------

@router.get("/route")
async def route(
    request: Request,
    coordinates: str = Query(...,
        description="Semicolon-separated lon,lat pairs: '92.1,24.8;93.5,25.1'"),
    overview: str = Query("full"),
    geometries: str = Query("geojson"),
    steps: bool = Query(False),
    annotations: bool = Query(True,
        description="Must be true for risk annotation (fetches wayids)"),
    alternatives: bool = Query(False),
) -> JSONResponse:
    """
    Truck-aware route between two or more NER coordinates.

    Proxies OSRM /route/v1/driving and annotates the response with
    risk_summary per route (max risk score, high/medium segment counts).
    """
    # Build the OSRM URL
    osrm_path = f"/route/v1/driving/{coordinates}"
    params = {
        "overview":     overview,
        "geometries":   geometries,
        "steps":        "true" if steps else "false",
        "annotations":  "true" if annotations else "false",
        "alternatives": "true" if alternatives else "false",
    }

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(f"{OSRM_URL}{osrm_path}", params=params)
    except httpx.ConnectError:
        raise HTTPException(
            status_code=503,
            detail=f"Cannot reach osrm-routed at {OSRM_URL}. "
                   "Is docker compose up -d osrm-routed running?"
        )

    if resp.status_code != 200:
        raise HTTPException(status_code=resp.status_code,
                            detail=resp.text)

    data = resp.json()

    # Annotate with risk metadata
    if annotations:
        data = _annotate_risk(data)

    return JSONResponse(content=data)
