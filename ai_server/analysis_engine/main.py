"""
Standalone entry point for the analysis_engine sub-application.

Use this to run ONLY the Analysis Engine service (e.g. during development):
    uvicorn analysis_engine.main:app --reload

In production the top-level ai_server/main.py mounts this via route.py.
"""

import os
import sys

_ANALYSIS_DIR = os.path.dirname(os.path.abspath(__file__))
_AI_SERVER_DIR = os.path.dirname(_ANALYSIS_DIR)
for _path in (_AI_SERVER_DIR, _ANALYSIS_DIR):
    if _path not in sys.path:
        sys.path.insert(0, _path)

try:
    from dotenv import load_dotenv
    load_dotenv(os.path.join(_ANALYSIS_DIR, ".env"))
    load_dotenv(os.path.join(_AI_SERVER_DIR, ".env"))
    load_dotenv()
except ImportError:
    pass

from contextlib import asynccontextmanager
from fastapi import FastAPI
from field_report_processor.app.db import SessionLocal
from analysis_engine.decay_runner import create_decay_scheduler

try:
    from analysis_engine.route import router
except ImportError:
    try:
        from .route import router
    except (ImportError, ValueError):
        from route import router


@asynccontextmanager
async def lifespan(app: FastAPI):
    scheduler = create_decay_scheduler(SessionLocal)
    scheduler.start()
    yield
    scheduler.shutdown()


app = FastAPI(
    title="PRAVAAH Analysis Engine",
    version="1.0.0",
    description="Flood risk prediction, district connectivity & disruption decay service",
    lifespan=lifespan,
)

app.include_router(router)
