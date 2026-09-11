from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.repositories.database import get_db
from app.schemas.incident import DisruptionIncident, TimelineEvent
from app.services.incident_service import IncidentService

router = APIRouter(prefix="/incidents", tags=["Incidents"])

@router.get("", response_model=List[DisruptionIncident])
def list_incidents(
    state: Optional[str] = Query(None),
    district: Optional[str] = Query(None),
    road: Optional[str] = Query(None),
    severity: Optional[str] = Query(None),
    incident_type: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """
    Retrieves active and historical disruption incidents with filter support.
    """
    incidents = IncidentService.get_active_incidents(db)

    # Filtering
    if state:
        incidents = [i for i in incidents if i.state.lower() == state.lower()]
    if district:
        incidents = [i for i in incidents if i.district.lower() == district.lower()]
    if road:
        incidents = [i for i in incidents if road.lower() in i.road_name.lower() or road.lower() in i.road_id.lower()]
    if severity:
        incidents = [i for i in incidents if i.severity.value.lower() == severity.lower()]
    if incident_type:
        incidents = [i for i in incidents if i.primary_incident_type.value.lower() == incident_type.lower()]
    if status:
        incidents = [i for i in incidents if i.status.value.lower() == status.lower()]

    return incidents

@router.get("/{incident_id}", response_model=DisruptionIncident)
def get_incident(incident_id: str, db: Session = Depends(get_db)):
    inc = IncidentService.get_incident_by_id(db, incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found.")
    return inc

@router.get("/{incident_id}/evidence")
def get_incident_evidence(incident_id: str, db: Session = Depends(get_db)):
    """GAP 16: Returns consolidated evidence bundle and explanations for an incident."""
    inc = IncidentService.get_incident_by_id(db, incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found.")
    return {
        "incident_id": inc.incident_id,
        "primary_incident_type": inc.primary_incident_type,
        "linked_report_ids": inc.linked_report_ids,
        "evidence_summary": inc.evidence_summary,
        "severity_breakdown": inc.severity_breakdown,
        "confidence_breakdown": inc.confidence_breakdown,
    }


@router.get("/{incident_id}/timeline", response_model=List[TimelineEvent])
def get_incident_timeline(incident_id: str, db: Session = Depends(get_db)):
    inc = IncidentService.get_incident_by_id(db, incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found.")
    return IncidentService.get_incident_timeline(db, incident_id)


@router.post("/{incident_id}/resolve")
def resolve_incident(incident_id: str, note: str = Query("Resolved by operator"), db: Session = Depends(get_db)):
    try:
        inc = IncidentService.resolve_incident(db, incident_id, note)
        return {"status": "SUCCESS", "message": f"Incident '{incident_id}' resolved.", "incident": inc}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


# ── GAP 17: Human Verification Workflow Endpoints ─────────────────────────────

@router.post("/{incident_id}/verify")
def verify_incident(
    incident_id: str,
    actor: str = Query("human_operator", description="Operator username or ID"),
    notes: str = Query("Verified by human operator", description="Verification notes"),
    db: Session = Depends(get_db),
):
    """Mark an incident as human-verified."""
    try:
        inc = IncidentService.verify_incident(db, incident_id, actor, notes)
        return {"status": "SUCCESS", "message": f"Incident '{incident_id}' verified.", "incident": inc}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post("/{incident_id}/reject")
def reject_incident(
    incident_id: str,
    actor: str = Query("human_operator", description="Operator username or ID"),
    notes: str = Query("Rejected as false report", description="Rejection reason"),
    db: Session = Depends(get_db),
):
    """Mark an incident as rejected (false alarm or invalid)."""
    try:
        inc = IncidentService.reject_incident(db, incident_id, actor, notes)
        return {"status": "SUCCESS", "message": f"Incident '{incident_id}' rejected.", "incident": inc}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.patch("/{incident_id}/severity")
def update_incident_severity(
    incident_id: str,
    severity: str = Query(..., description="New severity level: LOW | MODERATE | HIGH | CRITICAL"),
    actor: str = Query("human_operator", description="Operator username or ID"),
    notes: str = Query("Severity updated by human operator", description="Reason for change"),
    db: Session = Depends(get_db),
):
    """Manually adjust incident severity level."""
    valid_severities = {"LOW", "MODERATE", "HIGH", "CRITICAL"}
    if severity.upper() not in valid_severities:
        raise HTTPException(status_code=400, detail=f"Invalid severity '{severity}'. Must be one of {valid_severities}")
    try:
        inc = IncidentService.update_severity(db, incident_id, severity.upper(), actor, notes)
        return {"status": "SUCCESS", "message": f"Incident severity updated to {severity}.", "incident": inc}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.get("/{incident_id}/audit")
def get_incident_audit_trail(incident_id: str, db: Session = Depends(get_db)):
    """Retrieve human verification audit trail for an incident."""
    inc = IncidentService.get_incident_by_id(db, incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found.")
    audits = IncidentService.get_audit_history(db, incident_id)
    return [
        {
            "audit_id": a.audit_id,
            "incident_id": a.incident_id,
            "action": a.action,
            "actor": a.actor,
            "timestamp": a.timestamp,
            "previous_value": a.previous_value,
            "new_value": a.new_value,
            "notes": a.notes,
        }
        for a in audits
    ]

