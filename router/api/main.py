"""
api/main.py
===========
FastAPI application — thin proxy in front of osrm-routed with risk annotation.

Endpoints
---------
  GET /route   → proxied OSRM route + base_terrain_risk annotations per leg
  GET /table   → proxied OSRM table (distance/duration matrix)
  GET /health  → liveness check (pings both this API and osrm-routed)

Run
---
  uvicorn api.main:app --reload --port 8000

Environment variables
---------------------
  OSRM_URL    URL of osrm-routed (default: http://localhost:5000)
"""

from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.routes.route import router as route_router
from api.routes.table import router as table_router
from api.routes.webhook import router as webhook_router

OSRM_URL = os.getenv("OSRM_URL", "http://localhost:5000")

app = FastAPI(
    title="NER Logistics Router API",
    description=(
        "Truck-aware routing for India's North Eastern Region. "
        "Proxies osrm-routed and annotates responses with terrain risk metadata."
    ),
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

app.include_router(route_router)
app.include_router(table_router)
app.include_router(webhook_router)


@app.get("/health", tags=["meta"])
async def health() -> dict:
    """Liveness check — pings both this API and osrm-routed."""
    import httpx
    osrm_ok = False
    osrm_detail = ""
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            r = await client.get(f"{OSRM_URL}/nearest/v1/driving/92.0,24.0")
            osrm_ok = r.status_code == 200
            osrm_detail = f"HTTP {r.status_code}"
    except Exception as e:
        osrm_detail = str(e)

    return {
        "api": "ok",
        "osrm": "ok" if osrm_ok else "unreachable",
        "osrm_detail": osrm_detail,
        "osrm_url": OSRM_URL,
    }
