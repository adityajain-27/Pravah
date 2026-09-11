"""
Tests for AccessibilityAssessmentEngine (GAP 4)
"""
from app.intelligence.accessibility.accessibility_engine import AccessibilityAssessmentEngine
from app.schemas.field_report import FieldReport
from app.schemas.incident import AccessibilityStatus


def test_accessibility_completely_blocked():
    report = FieldReport(
        report_id="REP-ACC-01",
        text="Heavy mudslide on road. Vehicles are completely unable to pass.",
        accessibility_status="COMPLETELY_BLOCKED"
    )
    assessment = AccessibilityAssessmentEngine.assess(
        report,
        fused_incident_type="LANDSLIDE"
    )
    assert assessment.accessibility_status == AccessibilityStatus.COMPLETELY_BLOCKED
    assert assessment.confidence >= 0.80
    assert len(assessment.reasons) > 0


def test_accessibility_degraded():
    report = FieldReport(
        report_id="REP-ACC-02",
        text="Road has potholes and minor debris. Vehicles moving slowly with caution.",
        accessibility_status="DEGRADED"
    )
    assessment = AccessibilityAssessmentEngine.assess(
        report,
        fused_incident_type="ROAD_DAMAGE"
    )
    assert assessment.accessibility_status == AccessibilityStatus.DEGRADED
