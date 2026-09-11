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
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
import pandas as pd
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import JSONResponse

router = APIRouter(tags=["routing"])

OSRM_URL = os.getenv("OSRM_URL", "http://localhost:5000")
REPO_ROOT = Path(__file__).resolve().parent.parent.parent

# ---------------------------------------------------------------------------
# Load risk scores at startup (small CSV — fine to keep in memory)
# ---------------------------------------------------------------------------

_risk_scores: Dict[int, float] = {}


def _load_risk_scores() -> Dict[int, float]:
    csv_path = REPO_ROOT / "data" / "derived" / "risk_scores.csv"
    if not csv_path.exists():
        return {}
    try:
        df = pd.read_csv(csv_path, dtype={"way_id": int, "risk_score": float})
        return dict(zip(df["way_id"], df["risk_score"]))
    except Exception:
        return {}


# Loaded once on first request (lazy) — avoids startup crash if CSV not yet built
_loaded = False


def get_risk_scores() -> Dict[int, float]:
    global _risk_scores, _loaded
    if not _loaded:
        _risk_scores = _load_risk_scores()
        _loaded = True
    return _risk_scores


# ---------------------------------------------------------------------------
# Risk annotation helpers
# ---------------------------------------------------------------------------

def _annotate_risk(osrm_response: dict) -> dict:
    """
    Walk the OSRM route response and inject risk_summary into each route.

    OSRM encodes way IDs in route.legs[*].annotation.wayids (when
    annotations=true&overview=full is requested). If not present, we return
    a neutral summary.
    """
    scores = get_risk_scores()
    routes = osrm_response.get("routes", [])

    for route in routes:
        way_scores: List[float] = []
        for leg in route.get("legs", []):
            annotation = leg.get("annotation", {})
            way_ids = annotation.get("wayids", [])
            for wid in way_ids:
                s = scores.get(int(wid))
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
