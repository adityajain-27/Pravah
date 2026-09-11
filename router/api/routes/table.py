"""
api/routes/table.py
===================
/table endpoint — proxies OSRM's table service (many-to-many duration/
distance matrix) for multi-stop VRP-style optimization.

OSRM table request:
  GET /table/v1/driving/{coords}?sources=0;1&destinations=2;3;4

Returns OSRM's matrix response unchanged — no risk annotation needed here
since the table service is used for optimization (trip planning, dispatch),
not individual route display.
"""

from __future__ import annotations

import os
from typing import Optional

import httpx
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse

router = APIRouter(tags=["matrix"])

OSRM_URL = os.getenv("OSRM_URL", "http://localhost:5000")


@router.get("/table")
async def table(
    coordinates: str = Query(...,
        description="Semicolon-separated lon,lat pairs"),
    sources: Optional[str] = Query(None,
        description="Semicolon-separated source indices (default: all)"),
    destinations: Optional[str] = Query(None,
        description="Semicolon-separated destination indices (default: all)"),
    annotations: str = Query("duration,distance",
        description="Which values to return: duration, distance, or both"),
) -> JSONResponse:
    """
    Many-to-many duration/distance matrix between NER coordinates.

    Proxies OSRM /table/v1/driving. Use this for multi-stop route
    optimization (VRP), dispatch scheduling, or isochrone queries.
    """
    osrm_path = f"/table/v1/driving/{coordinates}"
    params: dict = {"annotations": annotations}
    if sources:
        params["sources"] = sources
    if destinations:
        params["destinations"] = destinations

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.get(f"{OSRM_URL}{osrm_path}", params=params)
    except httpx.ConnectError:
        raise HTTPException(
            status_code=503,
            detail=f"Cannot reach osrm-routed at {OSRM_URL}."
        )

    if resp.status_code != 200:
        raise HTTPException(status_code=resp.status_code, detail=resp.text)

    return JSONResponse(content=resp.json())
