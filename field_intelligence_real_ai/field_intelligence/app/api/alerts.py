from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.repositories.database import get_db
from app.models.db_models import DBAlert
from app.schemas.alert import Alert, AlertLevel, AlertType

router = APIRouter(prefix="/alerts", tags=["Alerts"])

@router.get("", response_model=List[Alert])
def list_alerts(
    alert_level: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    query = db.query(DBAlert).order_by(DBAlert.created_at.desc())
    if alert_level:
        query = query.filter(DBAlert.alert_level == alert_level.upper())
    
    dbalerts = query.all()
    return [
        Alert(
            alert_id=a.alert_id,
            incident_id=a.incident_id,
            alert_type=AlertType(a.alert_type),
            alert_level=AlertLevel(a.alert_level),
            title=a.title,
            message=a.message,
            road_id=a.road_id,
            road_name=a.road_name,
            location_summary=a.location_summary,
            latitude=a.latitude,
            longitude=a.longitude,
            incident_type=a.incident_type,
            severity=a.severity,
            accessibility_status=a.accessibility_status,
            confidence=a.confidence,
            created_at=a.created_at
        )
        for a in dbalerts
    ]
