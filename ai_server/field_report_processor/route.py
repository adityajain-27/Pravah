"""
All routes for the field_report_processor sub-application.

Moved here from app/api/reports.py + app/api/health.py so that:
  - fastapi_server/route.py can import this router directly
  - app/api/ is no longer the entry point for routes
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from field_report_processor.app.db import get_db
from field_report_processor.app.pipeline import process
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
# Voting endpoints
# ---------------------------------------------------------------------------

from pydantic import BaseModel
from typing import Optional
import uuid

class VoteCreate(BaseModel):
    voter_id: uuid.UUID
    vote: int
    comment: Optional[str] = None

from field_report_processor.app.votes.processor import process_vote, get_vote_summary

@router.post("/reports/{report_id}/votes")
async def submit_vote(
    report_id: str,
    vote_data: VoteCreate,
    db: AsyncSession = Depends(get_db),
):
    return await process_vote(db, report_id, str(vote_data.voter_id), vote_data.vote, vote_data.comment)

@router.get("/reports/{report_id}/votes")
async def get_votes(
    report_id: str,
    db: AsyncSession = Depends(get_db),
):
    return await get_vote_summary(db, report_id)


