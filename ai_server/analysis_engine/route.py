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


@router.post("/decay/run", tags=["scheduled-jobs"])
async def trigger_decay_sweep(db: AsyncSession = Depends(get_db)):
    """
    Manually trigger the disruption decay sweep.
    Processes all active disruptions, applies temporal alpha decay, and
    updates road_segments.current_speed and segment_state accordingly.
    Disruptions that have fully recovered (alpha >= 0.99) are marked resolved.
    """
    return await run_decay_sweep(db)

