"""
Analysis engine routes.
Exposes endpoints corresponding directly to analysis engine pipelines:
  - Flood risk prediction: maps to flood_prediction_pipeline.main()
  - District connectivity: maps to dist_connectivity.main()
"""

import os
import sys
from typing import List, Optional

_ANALYSIS_DIR = os.path.dirname(os.path.abspath(__file__))
_AI_SERVER_DIR = os.path.dirname(_ANALYSIS_DIR)
for _path in (_AI_SERVER_DIR, _ANALYSIS_DIR):
    if _path not in sys.path:
        sys.path.insert(0, _path)

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

try:
    from analysis_engine.flood_prediction_pipeline import main as flood_main
    from analysis_engine.dist_connectivity import main as connectivity_main
except ImportError:
    try:
        from .flood_prediction_pipeline import main as flood_main
        from .dist_connectivity import main as connectivity_main
    except (ImportError, ValueError):
        from flood_prediction_pipeline import main as flood_main
        from dist_connectivity import main as connectivity_main

router = APIRouter(tags=["analysis"])


# ---------------------------------------------------------------------------
# Request schemas
# ---------------------------------------------------------------------------

class FloodPredictionRequest(BaseModel):
    dry_run: bool = Field(default=False, description="Simulate run without writing to PostgreSQL")
    synthetic_data_dir: Optional[str] = Field(default=None, description="Directory containing synthetic CSVs (mock mode)")
    predict_live: bool = Field(default=True, description="Run live inference against latest database weather observations")
    route: Optional[str] = Field(default=None, description="Optional route label for disruption output")
    model_path: Optional[str] = Field(default=None, description="Optional custom XGBoost model JSON path")


class DistrictConnectivityRequest(BaseModel):
    district_ids: Optional[List[int]] = Field(default=None, description="Optional list of district zone_ids. If omitted, scores all 125 NER districts.")


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/health")
async def health():
    return {"status": "ok", "engine": "analysis"}


@router.post("/flood-prediction")
async def run_flood_prediction(req: FloodPredictionRequest = FloodPredictionRequest()):
    """
    Execute flood risk prediction pipeline for road segments.
    Maps directly to analysis_engine.flood_prediction_pipeline.main().
    """
    kwargs = {
        "dry_run": req.dry_run,
        "synthetic_data_dir": req.synthetic_data_dir,
        "predict_live": req.predict_live,
        "route": req.route,
    }
    if req.model_path:
        kwargs["model_path"] = req.model_path

    result = flood_main(**kwargs)
    if isinstance(result, dict) and result.get("status") == "error":
        raise HTTPException(status_code=500, detail=result.get("message", "Flood prediction pipeline failure"))
    return result


@router.post("/district-connectivity")
async def run_district_connectivity(req: DistrictConnectivityRequest = DistrictConnectivityRequest()):
    """
    Compute external (Task 1) and internal (Task 2) connectivity for NER districts.
    Maps directly to analysis_engine.dist_connectivity.main().
    """
    try:
        result = connectivity_main(district_ids=req.district_ids)
        return result
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"District connectivity job failure: {str(exc)}")


# ---------------------------------------------------------------------------
# Decay sweep — manual trigger for admin / testing
# The scheduler runs this automatically every 15 minutes in production.
# ---------------------------------------------------------------------------

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession
from field_report_processor.app.db import get_db
from analysis_engine.decay_runner import run_decay_sweep
from analysis_engine.sachet_ingest import (
    run_sachet_ingestion,
    get_scheduler_status,
    record_job_run,
    set_master_scheduler_state,
)


class SachetIngestRequest(BaseModel):
    states: Optional[List[str]] = Field(
        default=None,
        description="Optional list of SACHET state slugs to poll. Defaults to all 7 NER states: assam, arunachal, meghalaya, manipur, mizoram, nagaland, tripura.",
    )


@router.post("/decay/run", tags=["scheduled-jobs"])
async def trigger_decay_sweep(db: AsyncSession = Depends(get_db)):
    """
    Manually trigger the disruption decay sweep.
    Processes all active disruptions, applies temporal alpha decay, and
    updates road_segments.current_speed and segment_state accordingly.
    Disruptions that have fully recovered (alpha >= 0.99) are marked resolved.
    """
    res = await run_decay_sweep(db)
    record_job_run("disruption_decay", status="success", result=res, trigger="manual_api")
    return res


@router.post("/sachet/run", tags=["scheduled-jobs"])
async def trigger_sachet_ingestion(
    req: SachetIngestRequest = SachetIngestRequest(),
    db: AsyncSession = Depends(get_db),
):
    """
    Manually trigger SACHET CAP RSS feed ingestion across the 7 NER states.
    Filters for Geo/Met/Transport/Infra categories, deduplicates newer versions
    of the same alert within the unread RSS batch, resolves polygons, and writes
    into `sachet_alerts`.
    """
    res = await run_sachet_ingestion(db, states=req.states)
    record_job_run("sachet_ingestion", status="success", result=res, trigger="manual_api")
    return res


@router.post("/scheduler/off", tags=["scheduled-jobs"])
async def turn_master_scheduler_off():
    """
    Turn OFF (pause) the Master APScheduler (`scheduler.pause()`), freezing all
    background jobs (`sachet_ingestion`, `disruption_decay`, `district_connectivity`,
    `flood_prediction`) while developing/testing other features.
    """
    return set_master_scheduler_state(enabled=False)


@router.post("/scheduler/on", tags=["scheduled-jobs"])
async def turn_master_scheduler_on():
    """
    Turn ON (resume) the Master APScheduler (`scheduler.resume()`).
    Immediately schedules catch-up ticks across all registered jobs and resumes
    their normal periodic intervals.
    """
    return set_master_scheduler_state(enabled=True)


@router.get("/scheduler/status", tags=["scheduled-jobs"])
async def scheduler_status():
    """
    Method B live scheduler telemetry: returns `master_scheduler_state` ("ON"/"OFF"),
    run_count, scheduled_run_count, last_run_at, next_run_at, last_status,
    last_result, and execution history for all APScheduler jobs.
    """
    return get_scheduler_status()


