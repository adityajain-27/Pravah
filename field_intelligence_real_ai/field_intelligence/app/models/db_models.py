import json
from datetime import datetime
from sqlalchemy import Column, String, Float, DateTime, Text, ForeignKey, Boolean, Integer
from sqlalchemy.orm import declarative_base, relationship

Base = declarative_base()


class DBFieldReport(Base):
    __tablename__ = "field_reports"

    report_id = Column(String, primary_key=True, index=True)
    reporter_id = Column(String, nullable=True)
    timestamp = Column(DateTime, nullable=True)

    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    gps_accuracy_meters = Column(Float, nullable=True)

    text = Column(Text, nullable=True)
    voice_url = Column(String, nullable=True)

    photo_urls_json = Column(Text, default="[]")
    video_urls_json = Column(Text, default="[]")

    selected_incident_type = Column(String, nullable=True)
    selected_severity = Column(String, nullable=True)
    accessibility_status = Column(String, nullable=True)

    metadata_json = Column(Text, default="{}")
    completeness_score = Column(Float, default=0.0)
    validation_status_json = Column(Text, default="{}")

    # GAP 14 — Processing status tracking
    processing_status = Column(String, default="RECEIVED")
    processing_steps_json = Column(Text, default="{}")  # {step: status}
    processing_error = Column(Text, nullable=True)

    # Data source tagging (GAP 19)
    data_source = Column(String, default="REAL")

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class DBMediaFile(Base):
    """Stores metadata for uploaded media files (GAP 5)"""
    __tablename__ = "media_files"

    media_id = Column(String, primary_key=True, index=True)
    report_id = Column(String, nullable=True, index=True)
    original_filename = Column(String)
    mime_type = Column(String)
    file_size = Column(Integer)
    storage_path = Column(String)
    media_type = Column(String)  # photo | video | voice
    upload_timestamp = Column(DateTime, default=datetime.utcnow)
    processing_status = Column(String, default="PENDING")  # PENDING | PROCESSING | COMPLETED | FAILED
    processing_result_json = Column(Text, default="{}")


class DBIncident(Base):
    __tablename__ = "incidents"

    incident_id = Column(String, primary_key=True, index=True)
    primary_incident_type = Column(String, index=True)
    secondary_types_json = Column(Text, default="[]")

    # Location — all nullable (GAP 3: no fake location injection)
    location_status = Column(String, default="UNKNOWN")
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    road_id = Column(String, nullable=True, index=True)
    road_name = Column(String, nullable=True)
    road_segment = Column(String, nullable=True)
    district = Column(String, nullable=True, index=True)
    state = Column(String, nullable=True, index=True)

    severity = Column(String, index=True)
    accessibility_status = Column(String, default="UNKNOWN")

    confidence = Column(Float)
    data_quality_score = Column(Float)
    verification_status = Column(String, default="UNVERIFIED")

    status = Column(String, index=True, default="REPORTED")

    first_reported_at = Column(DateTime, default=datetime.utcnow)
    last_updated_at = Column(DateTime, default=datetime.utcnow)

    linked_report_ids_json = Column(Text, default="[]")
    evidence_summary_json = Column(Text, default="{}")
    severity_breakdown_json = Column(Text, default="[]")
    confidence_breakdown_json = Column(Text, default="{}")
    accessibility_assessment_json = Column(Text, default="{}")

    # Data source tagging
    data_source = Column(String, default="REAL")


class DBIncidentUpdate(Base):
    __tablename__ = "incident_updates"

    update_id = Column(String, primary_key=True)
    incident_id = Column(String, ForeignKey("incidents.incident_id"), index=True)
    timestamp = Column(DateTime, default=datetime.utcnow)
    state = Column(String)
    note = Column(Text)
    triggered_by = Column(String, default="SYSTEM")


class DBVerificationAudit(Base):
    """Audit trail for human verification actions (GAP 17)"""
    __tablename__ = "verification_audit"

    audit_id = Column(String, primary_key=True, index=True)
    incident_id = Column(String, ForeignKey("incidents.incident_id"), index=True)
    action = Column(String)          # VERIFY | REJECT | MODIFY_SEVERITY | MODIFY_ACCESSIBILITY
    actor = Column(String)           # who performed the action
    timestamp = Column(DateTime, default=datetime.utcnow)
    previous_value = Column(String, nullable=True)
    new_value = Column(String, nullable=True)
    notes = Column(Text, nullable=True)


class DBAlert(Base):
    __tablename__ = "alerts"

    alert_id = Column(String, primary_key=True, index=True)
    incident_id = Column(String, ForeignKey("incidents.incident_id"), index=True)
    alert_type = Column(String)
    alert_level = Column(String, index=True)
    title = Column(String)
    message = Column(Text)
    road_id = Column(String, nullable=True)
    road_name = Column(String, nullable=True)
    location_summary = Column(String, nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    incident_type = Column(String)
    severity = Column(String)
    accessibility_status = Column(String)
    confidence = Column(Float)
    suppressed = Column(Boolean, default=False)
    suppression_reason = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    metadata_json = Column(Text, default="{}")
