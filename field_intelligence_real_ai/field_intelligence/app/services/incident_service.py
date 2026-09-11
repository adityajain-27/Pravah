import json
from datetime import datetime, timezone
from typing import List, Optional, Any
from sqlalchemy.orm import Session
from app.models.db_models import DBIncident, DBIncidentUpdate, DBFieldReport, DBVerificationAudit
from app.schemas.incident import (
    DisruptionIncident, IncidentType, SeverityLevel, 
    AccessibilityStatus, IncidentLifecycleState, TimelineEvent, DuplicateCheckResult
)
from app.schemas.evidence import EvidenceBundle
from app.services.event_publisher import EventPublisher

import uuid

class IncidentService:
    """
    Manages Disruption Incident creation, duplicate merging, lifecycle transitions,
    and immutable historical timelines.
    """

    @classmethod
    def get_active_incidents(cls, db: Session) -> List[DisruptionIncident]:
        db_incidents = db.query(DBIncident).all()
        results = []
        for dbi in db_incidents:
            results.append(cls._to_schema(dbi))
        return results

    @classmethod
    def get_incident_by_id(cls, db: Session, incident_id: str) -> Optional[DisruptionIncident]:
        dbi = db.query(DBIncident).filter(DBIncident.incident_id == incident_id).first()
        return cls._to_schema(dbi) if dbi else None

    @classmethod
    def get_incident_timeline(cls, db: Session, incident_id: str) -> List[TimelineEvent]:
        updates = db.query(DBIncidentUpdate).filter(
            DBIncidentUpdate.incident_id == incident_id
        ).order_by(DBIncidentUpdate.timestamp.asc()).all()

        return [
            TimelineEvent(
                timestamp=u.timestamp,
                state=IncidentLifecycleState(u.state),
                note=u.note,
                triggered_by=u.triggered_by
            )
            for u in updates
        ]

    @classmethod
    def create_incident(
        cls,
        db: Session,
        report_id: str,
        bundle: EvidenceBundle,
        classification: Any,
        severity_assessment: Any,
        confidence: float,
        quality_score: float,
        accessibility_assessment: Any = None,
        data_source: str = "REAL",
    ) -> DisruptionIncident:

        incident_id = f"INC-{int(datetime.now().timestamp()*1000)}-{uuid.uuid4().hex[:4]}"
        loc = bundle.location_evidence

        # Accessibility is computed by the dedicated multi-source engine.
        if accessibility_assessment is not None:
            acc_status = accessibility_assessment.accessibility_status
        else:
            acc_status = (
                AccessibilityStatus.COMPLETELY_BLOCKED
                if bundle.text_evidence and bundle.text_evidence.road_impact == "BLOCKED"
                else AccessibilityStatus.PARTIALLY_BLOCKED
            )

        now = datetime.now(timezone.utc)
        
        dbi = DBIncident(
            incident_id=incident_id,
            primary_incident_type=classification.primary_incident_type.value,
            secondary_types_json=json.dumps([s.value for s in classification.secondary_incident_types]),
            location_status=loc.location_status if (loc and loc.location_status) else "UNKNOWN",
            latitude=loc.latitude if (loc and loc.latitude is not None) else None,
            longitude=loc.longitude if (loc and loc.longitude is not None) else None,
            road_id=loc.road_id if loc else None,
            road_name=loc.nearest_road if loc else None,
            road_segment=loc.road_segment if loc else None,
            district=loc.district if loc else None,
            state=loc.state if loc else None,
            severity=severity_assessment.overall_severity.value,
            accessibility_status=acc_status.value,
            confidence=confidence,
            data_quality_score=quality_score,
            verification_status="AI_ASSESSED",
            status=IncidentLifecycleState.REPORTED.value,
            first_reported_at=now,
            last_updated_at=now,
            linked_report_ids_json=json.dumps([report_id]),
            evidence_summary_json=json.dumps({
                "explanation": bundle.fusion_explanation,
                "supporting_evidence": classification.supporting_evidence
            }),
            severity_breakdown_json=json.dumps(severity_assessment.why_this_severity),
            accessibility_assessment_json=json.dumps(
                accessibility_assessment.model_dump(mode="json") if accessibility_assessment is not None else {}
            ),
            data_source=data_source,
        )

        db.add(dbi)
        db.commit()

        # Add initial timeline log
        cls._add_timeline_event(db, incident_id, IncidentLifecycleState.REPORTED, f"Incident reported via field report '{report_id}'.")
        
        # Advance lifecycle based on confidence
        if confidence >= 0.85:
            dbi.status = IncidentLifecycleState.HIGH_CONFIDENCE.value
            cls._add_timeline_event(db, incident_id, IncidentLifecycleState.HIGH_CONFIDENCE, f"Automated confidence validation passed ({int(confidence*100)}%).")
            db.commit()

        db.refresh(dbi)
        schema_inc = cls._to_schema(dbi)

        # Publish Integration Event
        EventPublisher.publish_event(
            event_type="INCIDENT_CREATED",
            incident_id=schema_inc.incident_id,
            incident_type=schema_inc.primary_incident_type.value,
            lat=schema_inc.latitude,
            lon=schema_inc.longitude,
            road_id=schema_inc.road_id,
            road_name=schema_inc.road_name,
            district=schema_inc.district,
            state=schema_inc.state,
            severity=schema_inc.severity.value,
            accessibility_status=schema_inc.accessibility_status.value,
            confidence=schema_inc.confidence,
            status=schema_inc.status.value
        )

        return schema_inc

    @classmethod
    def merge_with_incident(
        cls,
        db: Session,
        report_id: str,
        target_incident_id: str,
        bundle: EvidenceBundle,
        dup_result: DuplicateCheckResult
    ) -> DisruptionIncident:

        dbi = db.query(DBIncident).filter(DBIncident.incident_id == target_incident_id).first()
        if not dbi:
            raise ValueError(f"Target incident {target_incident_id} not found for merge.")

        # Link report ID
        linked = json.loads(dbi.linked_report_ids_json or "[]")
        if report_id not in linked:
            linked.append(report_id)
            dbi.linked_report_ids_json = json.dumps(linked)

        # Boost confidence with duplicate corroboration
        dbi.confidence = min(round(dbi.confidence + 0.05, 2), 0.99)
        dbi.last_updated_at = datetime.now(timezone.utc)

        db.commit()

        cls._add_timeline_event(
            db, 
            target_incident_id, 
            IncidentLifecycleState(dbi.status), 
            f"Duplicate report '{report_id}' merged into incident ({dup_result.similarity_score*100}% similarity)."
        )

        db.refresh(dbi)
        schema_inc = cls._to_schema(dbi)

        EventPublisher.publish_event(
            event_type="INCIDENT_UPDATED",
            incident_id=schema_inc.incident_id,
            incident_type=schema_inc.primary_incident_type.value,
            lat=schema_inc.latitude,
            lon=schema_inc.longitude,
            road_id=schema_inc.road_id,
            road_name=schema_inc.road_name,
            district=schema_inc.district,
            state=schema_inc.state,
            severity=schema_inc.severity.value,
            accessibility_status=schema_inc.accessibility_status.value,
            confidence=schema_inc.confidence,
            status=schema_inc.status.value,
            payload={"merged_report_id": report_id, "duplicate_similarity": dup_result.similarity_score}
        )

        return schema_inc

    @classmethod
    def resolve_incident(cls, db: Session, incident_id: str, note: str) -> DisruptionIncident:
        dbi = db.query(DBIncident).filter(DBIncident.incident_id == incident_id).first()
        if not dbi:
            raise ValueError(f"Incident {incident_id} not found.")

        dbi.status = IncidentLifecycleState.RESOLVED.value
        dbi.accessibility_status = AccessibilityStatus.FULLY_ACCESSIBLE.value
        dbi.last_updated_at = datetime.now(timezone.utc)

        db.commit()

        cls._add_timeline_event(db, incident_id, IncidentLifecycleState.RESOLVED, f"Incident resolved: {note}")

        db.refresh(dbi)
        schema_inc = cls._to_schema(dbi)

        EventPublisher.publish_event(
            event_type="INCIDENT_RESOLVED",
            incident_id=schema_inc.incident_id,
            incident_type=schema_inc.primary_incident_type.value,
            lat=schema_inc.latitude,
            lon=schema_inc.longitude,
            road_id=schema_inc.road_id,
            road_name=schema_inc.road_name,
            district=schema_inc.district,
            state=schema_inc.state,
            severity=schema_inc.severity.value,
            accessibility_status=schema_inc.accessibility_status.value,
            confidence=schema_inc.confidence,
            status=schema_inc.status.value,
            payload={"resolution_note": note}
        )

        return schema_inc

    @classmethod
    def verify_incident(cls, db: Session, incident_id: str, actor: str, notes: str) -> DisruptionIncident:
        dbi = db.query(DBIncident).filter(DBIncident.incident_id == incident_id).first()
        if not dbi:
            raise ValueError(f"Incident {incident_id} not found.")

        prev_status = dbi.verification_status
        dbi.verification_status = "VERIFIED"
        dbi.status = IncidentLifecycleState.VERIFIED.value
        dbi.last_updated_at = datetime.now(timezone.utc)

        audit = DBVerificationAudit(
            audit_id=f"AUD-{uuid.uuid4().hex[:12]}",
            incident_id=incident_id,
            action="VERIFY",
            actor=actor,
            timestamp=datetime.now(timezone.utc),
            previous_value=prev_status,
            new_value="VERIFIED",
            notes=notes,
        )
        db.add(audit)
        db.commit()

        cls._add_timeline_event(db, incident_id, IncidentLifecycleState.VERIFIED, f"Human verification confirmed by {actor}: {notes}", triggered_by=actor)
        db.refresh(dbi)
        return cls._to_schema(dbi)

    @classmethod
    def reject_incident(cls, db: Session, incident_id: str, actor: str, notes: str) -> DisruptionIncident:
        dbi = db.query(DBIncident).filter(DBIncident.incident_id == incident_id).first()
        if not dbi:
            raise ValueError(f"Incident {incident_id} not found.")

        prev_status = dbi.verification_status
        dbi.verification_status = "REJECTED"
        dbi.status = IncidentLifecycleState.RESOLVED.value
        dbi.last_updated_at = datetime.now(timezone.utc)

        audit = DBVerificationAudit(
            audit_id=f"AUD-{uuid.uuid4().hex[:12]}",
            incident_id=incident_id,
            action="REJECT",
            actor=actor,
            timestamp=datetime.now(timezone.utc),
            previous_value=prev_status,
            new_value="REJECTED",
            notes=notes,
        )
        db.add(audit)
        db.commit()

        cls._add_timeline_event(db, incident_id, IncidentLifecycleState.RESOLVED, f"Incident rejected by {actor}: {notes}", triggered_by=actor)
        db.refresh(dbi)
        return cls._to_schema(dbi)

    @classmethod
    def update_severity(cls, db: Session, incident_id: str, new_severity: str, actor: str, notes: str) -> DisruptionIncident:
        dbi = db.query(DBIncident).filter(DBIncident.incident_id == incident_id).first()
        if not dbi:
            raise ValueError(f"Incident {incident_id} not found.")

        prev_sev = dbi.severity
        dbi.severity = new_severity
        dbi.last_updated_at = datetime.now(timezone.utc)

        audit = DBVerificationAudit(
            audit_id=f"AUD-{uuid.uuid4().hex[:12]}",
            incident_id=incident_id,
            action="MODIFY_SEVERITY",
            actor=actor,
            timestamp=datetime.now(timezone.utc),
            previous_value=prev_sev,
            new_value=new_severity,
            notes=notes,
        )
        db.add(audit)
        db.commit()

        cls._add_timeline_event(db, incident_id, IncidentLifecycleState(dbi.status), f"Severity updated from {prev_sev} to {new_severity} by {actor}: {notes}", triggered_by=actor)
        db.refresh(dbi)
        return cls._to_schema(dbi)

    @classmethod
    def get_audit_history(cls, db: Session, incident_id: str) -> List[DBVerificationAudit]:
        return db.query(DBVerificationAudit).filter(DBVerificationAudit.incident_id == incident_id).order_by(DBVerificationAudit.timestamp.asc()).all()

    @staticmethod
    def _add_timeline_event(db: Session, incident_id: str, state: IncidentLifecycleState, note: str, triggered_by: str = "SYSTEM"):
        up = DBIncidentUpdate(
            update_id=f"UPD-{uuid.uuid4().hex[:12]}",
            incident_id=incident_id,
            timestamp=datetime.now(timezone.utc),
            state=state.value,
            note=note,
            triggered_by=triggered_by
        )
        db.add(up)
        db.commit()

    @staticmethod
    def _to_schema(dbi: DBIncident) -> DisruptionIncident:
        return DisruptionIncident(
            incident_id=dbi.incident_id,
            primary_incident_type=IncidentType(dbi.primary_incident_type),
            secondary_incident_types=[IncidentType(s) for s in json.loads(dbi.secondary_types_json or "[]")],
            latitude=dbi.latitude,
            longitude=dbi.longitude,
            road_id=dbi.road_id,
            road_name=dbi.road_name,
            road_segment=dbi.road_segment,
            district=dbi.district,
            state=dbi.state,
            severity=SeverityLevel(dbi.severity),
            accessibility_status=AccessibilityStatus(dbi.accessibility_status),
            confidence=dbi.confidence,
            data_quality_score=dbi.data_quality_score,
            verification_status=dbi.verification_status,
            first_reported_at=dbi.first_reported_at,
            last_updated_at=dbi.last_updated_at,
            status=IncidentLifecycleState(dbi.status),
            linked_report_ids=json.loads(dbi.linked_report_ids_json or "[]"),
            evidence_summary=json.loads(dbi.evidence_summary_json or "{}"),
            severity_breakdown=json.loads(dbi.severity_breakdown_json or "[]")
        )
