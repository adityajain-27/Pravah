import json
import logging
from datetime import datetime, timezone
from typing import List, Optional
from sqlalchemy.orm import Session
from app.models.db_models import DBAlert
from app.schemas.alert import Alert, AlertLevel, AlertType
from app.schemas.incident import DisruptionIncident, SeverityLevel, AccessibilityStatus
from app.services.event_publisher import EventPublisher

logger = logging.getLogger("field_intelligence.alerts")

import uuid

class AlertIntelligenceEngine:
    """
    Determines alert necessity, assigns alert levels (INFO, WATCH, WARNING, HIGH_ALERT, CRITICAL_ALERT),
    handles low confidence suppression, and enforces strict alert deduplication.
    """

    @classmethod
    def evaluate_and_trigger_alert(
        cls,
        db: Session,
        incident: DisruptionIncident,
        is_new_incident: bool,
        previous_severity: Optional[SeverityLevel] = None,
        previous_status: Optional[str] = None
    ) -> Optional[Alert]:

        alert_type: Optional[AlertType] = None

        if is_new_incident:
            alert_type = AlertType.NEW_INCIDENT
        elif previous_severity and incident.severity != previous_severity:
            # Check if severity increased
            sev_order = {"LOW": 1, "MODERATE": 2, "HIGH": 3, "CRITICAL": 4}
            if sev_order.get(incident.severity.value, 0) > sev_order.get(previous_severity.value, 0):
                alert_type = AlertType.SEVERITY_INCREASE
        elif incident.status.value == "RESOLVED" and previous_status != "RESOLVED":
            alert_type = AlertType.RESOLUTION

        if not alert_type:
            logger.info(f"Alert engine skipped alert for incident {incident.incident_id} (No state change requiring alert).")
            return None

        # Low confidence suppression check (GAP 18)
        suppressed = False
        suppression_reason = None
        if incident.confidence < 0.50 and incident.severity != SeverityLevel.CRITICAL:
            suppressed = True
            suppression_reason = f"Low confidence score ({int(incident.confidence*100)}%) below alert threshold"
            logger.info(f"Alert suppressed for incident {incident.incident_id}: {suppression_reason}")

        # Determine Alert Level
        alert_level = cls._determine_alert_level(incident, alert_type)

        # Deduplication Check: Check DB for identical recent alert
        existing_alert = db.query(DBAlert).filter(
            DBAlert.incident_id == incident.incident_id,
            DBAlert.alert_type == alert_type.value,
            DBAlert.severity == incident.severity.value
        ).first()

        if existing_alert and alert_type != AlertType.RESOLUTION:
            logger.info(f"Duplicate alert suppressed for incident {incident.incident_id} [{alert_type.value} - {incident.severity.value}]")
            return None

        # Build Alert
        alert_id = f"ALT-{uuid.uuid4().hex[:12]}"
        road_name_str = incident.road_name or "Unspecified Location"
        loc_summary = f"{incident.district or 'Unknown District'}, {incident.state or 'NER'}"
        title = f"{alert_level.value.replace('_', ' ')}: {incident.primary_incident_type.value} on {road_name_str}"
        message = (
            f"{incident.primary_incident_type.value} reported on {road_name_str} ({loc_summary}). "
            f"Accessibility Status: {incident.accessibility_status.value}. Severity: {incident.severity.value}. "
            f"Confidence: {int(incident.confidence*100)}%."
        )

        db_alert = DBAlert(
            alert_id=alert_id,
            incident_id=incident.incident_id,
            alert_type=alert_type.value,
            alert_level=alert_level.value,
            title=title,
            message=message,
            road_id=incident.road_id,
            road_name=incident.road_name,
            location_summary=loc_summary,
            latitude=incident.latitude,
            longitude=incident.longitude,
            incident_type=incident.primary_incident_type.value,
            severity=incident.severity.value,
            accessibility_status=incident.accessibility_status.value,
            confidence=incident.confidence,
            suppressed=suppressed,
            suppression_reason=suppression_reason,
            created_at=datetime.now(timezone.utc),
            metadata_json=json.dumps({"severity_breakdown": incident.severity_breakdown})
        )

        db.add(db_alert)
        db.commit()
        db.refresh(db_alert)

        if not suppressed:
            # Publish Event to GIS / Command Center / Notification Bus
            EventPublisher.publish_event(
                event_type="ALERT_PUBLISHED",
                incident_id=incident.incident_id,
                incident_type=incident.primary_incident_type.value,
                lat=incident.latitude,
                lon=incident.longitude,
                road_id=incident.road_id,
                road_name=incident.road_name,
                district=incident.district,
                state=incident.state,
                severity=incident.severity.value,
                accessibility_status=incident.accessibility_status.value,
                confidence=incident.confidence,
                status=incident.status.value,
                payload={"alert_id": alert_id, "alert_level": alert_level.value, "title": title}
            )

        return Alert(
            alert_id=db_alert.alert_id,
            incident_id=db_alert.incident_id,
            alert_type=alert_type,
            alert_level=alert_level,
            title=db_alert.title,
            message=db_alert.message,
            road_id=db_alert.road_id,
            road_name=db_alert.road_name,
            location_summary=db_alert.location_summary,
            latitude=db_alert.latitude,
            longitude=db_alert.longitude,
            incident_type=db_alert.incident_type,
            severity=db_alert.severity,
            accessibility_status=db_alert.accessibility_status,
            confidence=db_alert.confidence,
            created_at=db_alert.created_at
        )

    @staticmethod
    def _determine_alert_level(incident: DisruptionIncident, alert_type: AlertType) -> AlertLevel:
        if alert_type == AlertType.RESOLUTION:
            return AlertLevel.INFO

        if incident.severity == SeverityLevel.CRITICAL:
            return AlertLevel.CRITICAL_ALERT
        elif incident.severity == SeverityLevel.HIGH:
            return AlertLevel.HIGH_ALERT
        elif incident.severity == SeverityLevel.MODERATE:
            return AlertLevel.WARNING if incident.accessibility_status == AccessibilityStatus.PARTIALLY_BLOCKED else AlertLevel.WATCH
        else:
            return AlertLevel.INFO
