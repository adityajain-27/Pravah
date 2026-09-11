"""
All routes for the field_report_processor sub-application.

Moved here from app/api/reports.py + app/api/health.py so that:
  - fastapi_server/route.py can import this router directly
  - app/api/ is no longer the entry point for routes
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from field_report_processor.app.db import get_db, get_field_report
from field_report_processor.app.pipeline.complete_pipeline import process
from field_report_processor.app.schemas.field_report import FieldReportCreate

router = APIRouter(tags=["field-reports"])


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

@router.get("/health")
async def health():
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# Submit a new field report — runs the full pipeline, writes to DB
# ---------------------------------------------------------------------------

@router.post("/reports")
async def submit(
    report: FieldReportCreate,
    db: AsyncSession = Depends(get_db),
):
    return await process(db, report)


# ---------------------------------------------------------------------------
# Retrieve a previously processed report
# ---------------------------------------------------------------------------

async def _require_report(report_id: str, db: AsyncSession) -> dict:
    record = await get_field_report(db, report_id)
    if not record:
        raise HTTPException(status_code=404, detail="report not found")
    return record


@router.get("/reports/{report_id}")
async def get_report(
    report_id: str,
    db: AsyncSession = Depends(get_db),
):
    return await _require_report(report_id, db)
