"""
Top-level FastAPI application for the PRAVAAH FastAPI gateway.

Mounts routers from both sub-applications:
  - field_report_processor  →  /frp/...
  - analysis_engine         →  /analysis/...

Runs unified background schedulers via APScheduler in FastAPI lifespan:
  - Disruption decay sweep: every 15 minutes
  - District connectivity matrix: every 30 minutes
  - Flood risk prediction: every 60 minutes
"""

import asyncio
from contextlib import asynccontextmanager
import logging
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
from apscheduler.schedulers.asyncio import AsyncIOScheduler

from field_report_processor.app.db import SessionLocal
from analysis_engine.decay_runner import run_decay_sweep
from analysis_engine.dist_connectivity import main as run_connectivity
from analysis_engine.flood_prediction_pipeline import main as run_flood_prediction

try:
    from route import router
except ImportError:
    from ai_server.route import router

logger = logging.getLogger(__name__)


def create_master_scheduler() -> AsyncIOScheduler:
    """
    Unified APScheduler instance orchestrating background analysis pipelines.
    Runs non-async jobs (connectivity, flood inference) inside asyncio.to_thread
    to preserve FastAPI event loop responsiveness.
    """
    scheduler = AsyncIOScheduler(timezone="Asia/Kolkata")

    # 1. Disruption Decay Sweep (Every 15 minutes)
    async def _decay_job():
        try:
            async with SessionLocal() as db:
                result = await run_decay_sweep(db)
                logger.info("Scheduled decay sweep completed: %s", result)
        except Exception:
            logger.exception("Scheduled decay sweep encountered an error")

    # 2. District Connectivity Matrix (Every 30 minutes)
    async def _connectivity_job():
        try:
            logger.info("Starting scheduled district connectivity calculation...")
            result = await asyncio.to_thread(run_connectivity)
            logger.info("Scheduled district connectivity completed: %s", result.get("status", "success"))
        except Exception:
            logger.exception("Scheduled district connectivity calculation failed")

    # 3. Flood Risk Prediction Pipeline (Every 60 minutes)
    async def _flood_job():
        try:
            logger.info("Starting scheduled flood risk prediction...")
            result = await asyncio.to_thread(run_flood_prediction, predict_live=True)
            logger.info("Scheduled flood risk prediction completed: %s", result.get("status", "success"))
        except Exception:
            logger.exception("Scheduled flood risk prediction failed")

    scheduler.add_job(_decay_job, "interval", minutes=15, id="disruption_decay", coalesce=True)
    scheduler.add_job(_connectivity_job, "interval", minutes=30, id="district_connectivity", coalesce=True)
    scheduler.add_job(_flood_job, "interval", minutes=60, id="flood_prediction", coalesce=True)

    return scheduler


@asynccontextmanager
async def lifespan(app: FastAPI):
    scheduler = create_master_scheduler()
    scheduler.start()
    logger.info("Master analysis scheduler started with jobs: decay (15m), connectivity (30m), flood (60m)")
    yield
    scheduler.shutdown(wait=False)
    logger.info("Master analysis scheduler shut down.")


app = FastAPI(
    title="PRAVAAH FastAPI Gateway",
    version="1.0.0",
    description="Evidence-to-Impact Spatial Intelligence Engine & Multi-Modal Analysis Engine",
    lifespan=lifespan,
)

app.include_router(router)
