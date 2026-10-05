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
from analysis_engine.sachet_ingest import (
    run_sachet_ingestion,
    register_scheduler,
    record_job_run,
    is_master_scheduler_default_enabled,
)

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
    sachet_interval_min = int(os.environ.get("SACHET_POLL_INTERVAL_MINUTES", "15"))

    # 1. SACHET CAP RSS Feed Ingestion (Every 15 minutes default, all 7 NER states)
    async def _sachet_job(trigger: str = "scheduled"):
        try:
            async with SessionLocal() as db:
                result = await run_sachet_ingestion(db)
                record_job_run("sachet_ingestion", status="success", result=result, trigger=trigger)
                logger.info(
                    "Scheduled SACHET ingestion completed: rss=%s, unread=%s, dropped=%s, inserted=%s",
                    result.get("rss_items_total"),
                    result.get("unread_candidates"),
                    result.get("superseded_in_batch_dropped"),
                    result.get("inserted_count"),
                )
        except Exception as exc:
            record_job_run("sachet_ingestion", status="error", error=str(exc), trigger=trigger)
            logger.exception("Scheduled SACHET ingestion encountered an error")

    # 2. Disruption Decay Sweep (Every 15 minutes)
    async def _decay_job():
        try:
            async with SessionLocal() as db:
                result = await run_decay_sweep(db)
                record_job_run("disruption_decay", status="success", result=result, trigger="scheduled")
                logger.info("Scheduled decay sweep completed: %s", result)
        except Exception as exc:
            record_job_run("disruption_decay", status="error", error=str(exc), trigger="scheduled")
            logger.exception("Scheduled decay sweep encountered an error")

    # 3. District Connectivity Matrix (Every 30 minutes)
    async def _connectivity_job():
        try:
            logger.info("Starting scheduled district connectivity calculation...")
            result = await asyncio.to_thread(run_connectivity)
            record_job_run("district_connectivity", status="success", result=result, trigger="scheduled")
            logger.info("Scheduled district connectivity completed: %s", result.get("status", "success"))
        except Exception as exc:
            record_job_run("district_connectivity", status="error", error=str(exc), trigger="scheduled")
            logger.exception("Scheduled district connectivity calculation failed")

    # 4. Flood Risk Prediction Pipeline (Every 60 minutes)
    async def _flood_job():
        try:
            logger.info("Starting scheduled flood risk prediction...")
            result = await asyncio.to_thread(run_flood_prediction, predict_live=True)
            record_job_run("flood_prediction", status="success", result=result, trigger="scheduled")
            logger.info("Scheduled flood risk prediction completed: %s", result.get("status", "success"))
        except Exception as exc:
            record_job_run("flood_prediction", status="error", error=str(exc), trigger="scheduled")
            logger.exception("Scheduled flood risk prediction failed")

    scheduler.add_job(_sachet_job, "interval", minutes=sachet_interval_min, id="sachet_ingestion", coalesce=True)
    scheduler.add_job(_decay_job, "interval", minutes=15, id="disruption_decay", coalesce=True)
    scheduler.add_job(_connectivity_job, "interval", minutes=30, id="district_connectivity", coalesce=True)
    scheduler.add_job(_flood_job, "interval", minutes=60, id="flood_prediction", coalesce=True)

    register_scheduler(scheduler)
    return scheduler, _sachet_job


@asynccontextmanager
async def lifespan(app: FastAPI):
    scheduler, initial_sachet_job = create_master_scheduler()
    sachet_interval_min = int(os.environ.get("SACHET_POLL_INTERVAL_MINUTES", "15"))

    if is_master_scheduler_default_enabled():
        scheduler.start()
        logger.info(
            "Master analysis scheduler started (ON) with jobs: sachet (%dm), decay (15m), connectivity (30m), flood (60m)",
            sachet_interval_min,
        )
        # Trigger an initial background SACHET poll on boot so the database is immediately fresh
        asyncio.create_task(initial_sachet_job(trigger="startup"))
    else:
        scheduler.start(paused=True)
        logger.info(
            "Master analysis scheduler started in OFF (paused) state via SCHEDULER_ENABLED=false. "
            "Turn ON anytime via POST /analysis/scheduler/on"
        )

    yield
    scheduler.shutdown(wait=False)
    logger.info("Master analysis scheduler shut down.")


from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="PRAVAAH FastAPI Gateway",
    version="1.0.0",
    description="Evidence-to-Impact Spatial Intelligence Engine & Multi-Modal Analysis Engine",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)


