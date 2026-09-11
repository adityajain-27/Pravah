"""
Background Processing Service (GAP 14 + GAP 15)
==================================================
Executes the ingestion pipeline steps asynchronously while tracking step-by-step
status in the database.
"""
import json
import logging
from datetime import datetime, timezone
from typing import Dict, Any

from sqlalchemy.orm import Session
from app.repositories.database import SessionLocal
from app.models.db_models import DBFieldReport
from app.schemas.field_report import FieldReport
from app.services.ingestion import pipeline_instance

logger = logging.getLogger("field_intelligence.background")


class BackgroundProcessingService:
    """
    Service for running report processing asynchronously and updating status at each step.
    """

    @classmethod
    def process_report_async(cls, report_dict: dict):
        """
        Background task entrypoint. Creates its own DB session.
        """
        db: Session = SessionLocal()
        try:
            # Extract internal flags not part of the FieldReport schema
            skip_initial_db_write = report_dict.pop("_skip_initial_db_write", False)

            report = FieldReport(**report_dict)
            report_id = report.report_id

            cls._update_step(db, report_id, "PROCESSING", "VALIDATING")
            
            # Execute pipeline — pass flag so it won't re-insert the pre-saved record
            result = pipeline_instance.process_report(db, report, skip_initial_db_write=skip_initial_db_write)

            cls._update_step(db, report_id, "COMPLETED", "COMPLETED", result=result)
            logger.info(f"Background processing completed for report '{report_id}'")
        except Exception as e:
            logger.exception(f"Background processing error: {e}")
            if "report_id" in report_dict:
                cls._update_step(db, report_dict["report_id"], "FAILED", "FAILED", error=str(e))
        finally:
            db.close()

    @staticmethod
    def _update_step(
        db: Session,
        report_id: str,
        status: str,
        current_step: str,
        result: Any = None,
        error: str = None,
    ):
        dbr = db.query(DBFieldReport).filter(DBFieldReport.report_id == report_id).first()
        if dbr:
            dbr.processing_status = status
            steps = json.loads(dbr.processing_steps_json or "{}")
            steps[current_step] = {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "status": "COMPLETED" if status == "COMPLETED" else ("FAILED" if status == "FAILED" else "IN_PROGRESS"),
            }
            dbr.processing_steps_json = json.dumps(steps)
            if error:
                dbr.processing_error = error
            dbr.updated_at = datetime.now(timezone.utc)
            db.commit()
