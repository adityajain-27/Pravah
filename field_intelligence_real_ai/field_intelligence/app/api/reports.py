import json
from datetime import datetime, timezone
from typing import Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks, Query, status
from sqlalchemy.orm import Session
from app.repositories.database import get_db
from app.schemas.field_report import FieldReport
from app.services.ingestion import pipeline_instance
from app.services.background_processor import BackgroundProcessingService
from app.models.db_models import DBFieldReport, DBIncident

router = APIRouter(prefix="/field-reports", tags=["Field Reports"])

@router.post("", status_code=status.HTTP_201_CREATED)
def submit_field_report(
    report: FieldReport,
    background_tasks: BackgroundTasks,
    async_processing: bool = Query(False, description="Process report asynchronously in background"),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """
    Submits a raw multimodal field report.
    Supports both synchronous processing (default) and background async processing.
    """
    if not report.timestamp:
        report.timestamp = datetime.now(timezone.utc)

    if async_processing:
        # Pre-save report shell in DB
        db_report = DBFieldReport(
            report_id=report.report_id,
            reporter_id=report.reporter_id,
            timestamp=report.timestamp,
            latitude=report.latitude,
            longitude=report.longitude,
            gps_accuracy_meters=report.gps_accuracy_meters,
            text=report.text,
            voice_url=report.voice_url,
            photo_urls_json=json.dumps(report.photo_urls),
            video_urls_json=json.dumps(report.video_urls),
            selected_incident_type=report.selected_incident_type,
            selected_severity=report.selected_severity,
            accessibility_status=report.accessibility_status,
            metadata_json=json.dumps(report.metadata),
            processing_status="RECEIVED",
            processing_steps_json=json.dumps({"RECEIVED": {"timestamp": datetime.now(timezone.utc).isoformat(), "status": "COMPLETED"}}),
        )
        db.add(db_report)
        db.commit()

        report_dict = report.model_dump(mode="json")
        report_dict["_skip_initial_db_write"] = True  # record already pre-saved above
        background_tasks.add_task(BackgroundProcessingService.process_report_async, report_dict)
        return {
            "status": "ACCEPTED",
            "report_id": report.report_id,
            "message": f"Report '{report.report_id}' accepted for background processing.",
            "processing_status_url": f"/api/v1/field-reports/{report.report_id}/status",
        }

    try:
        result = pipeline_instance.process_report(db, report)
        return result
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error processing field report: {str(e)}"
        )

@router.get("/{report_id}")
def get_field_report(report_id: str, db: Session = Depends(get_db)):
    dbr = db.query(DBFieldReport).filter(DBFieldReport.report_id == report_id).first()
    if not dbr:
        raise HTTPException(status_code=404, detail=f"Report '{report_id}' not found.")
    return dbr

@router.get("/{report_id}/status")
def get_report_processing_status(report_id: str, db: Session = Depends(get_db)):
    dbr = db.query(DBFieldReport).filter(DBFieldReport.report_id == report_id).first()
    if not dbr:
        raise HTTPException(status_code=404, detail=f"Report '{report_id}' not found.")

    # Find associated incident if any
    linked_inc = db.query(DBIncident).filter(
        DBIncident.linked_report_ids_json.contains(report_id)
    ).first()

    return {
        "report_id": report_id,
        "processing_status": dbr.processing_status or "COMPLETED",
        "processing_steps": json.loads(dbr.processing_steps_json or "{}"),
        "processing_error": dbr.processing_error,
        "completeness_score": dbr.completeness_score,
        "created_at": dbr.created_at,
        "linked_incident_id": linked_inc.incident_id if linked_inc else None,
        "incident_status": linked_inc.status if linked_inc else ("PENDING" if dbr.processing_status != "COMPLETED" else "NONE"),
    }
