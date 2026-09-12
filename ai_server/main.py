"""
Top-level FastAPI application for the PRAVAAH FastAPI gateway.

Mounts routers from both sub-applications:
  - field_report_processor  →  /frp/...
  - analysis_engine         →  /analysis/...  (stub — routes to be added)
"""

from fastapi import FastAPI
from route import router

app = FastAPI(
    title="PRAVAAH FastAPI Gateway",
    version="1.0.0",
    description="Evidence-to-Impact Spatial Intelligence Engine + Analysis Engine",
)

app.include_router(router)
