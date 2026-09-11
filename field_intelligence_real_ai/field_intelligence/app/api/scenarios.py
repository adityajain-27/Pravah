from typing import Dict, Any, List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.repositories.database import get_db
from app.schemas.field_report import FieldReport
from app.services.ingestion import pipeline_instance
from app.services.event_publisher import EventPublisher
from scripts.seed_scenarios import SCENARIOS

router = APIRouter(prefix="/scenarios", tags=["Demo Scenarios"])

@router.get("", response_model=List[Dict[str, Any]])
def list_scenarios():
    return [
        {
            "id": s["id"],
            "name": s["name"],
            "description": s["description"]
        }
        for s in SCENARIOS.values()
    ]

@router.post("/{scenario_id}/execute")
def execute_scenario(scenario_id: str, db: Session = Depends(get_db)):
    sc = SCENARIOS.get(scenario_id.lower())
    if not sc:
        raise HTTPException(status_code=404, detail=f"Scenario '{scenario_id}' not found.")

    report_dict = sc["report"]
    report = FieldReport(**report_dict)
    
    result = pipeline_instance.process_report(db, report)
    return {
        "scenario": sc["name"],
        "description": sc["description"],
        "result": result
    }

@router.get("/events/stream")
def get_event_stream():
    return EventPublisher.get_event_history()
