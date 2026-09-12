"""
Top-level FastAPI application for the PRAVAAH FastAPI gateway.

Mounts routers from both sub-applications:
  - field_report_processor  →  /frp/...
  - analysis_engine         →  /analysis/...  (stub — routes to be added)
"""

import os
import sys

_AI_SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
if _AI_SERVER_DIR not in sys.path:
    sys.path.insert(0, _AI_SERVER_DIR)

try:
    from dotenv import load_dotenv
    load_dotenv(os.path.join(_AI_SERVER_DIR, ".env"))
    load_dotenv()
except ImportError:
    pass

from fastapi import FastAPI

try:
    from route import router
except ImportError:
    from ai_server.route import router

app = FastAPI(
    title="PRAVAAH FastAPI Gateway",
    version="1.0.0",
    description="Evidence-to-Impact Spatial Intelligence Engine + Analysis Engine",
)

app.include_router(router)
