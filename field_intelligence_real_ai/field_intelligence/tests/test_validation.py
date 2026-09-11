from datetime import datetime, timezone, timedelta
from app.schemas.field_report import FieldReport
from app.services.validation import ValidationEngine

def test_valid_report_validation():
    report = FieldReport(
        report_id="REP-TEST-01",
        latitude=27.58,
        longitude=91.86,
        gps_accuracy_meters=10.0,
        text="Landslide blocking highway",
        timestamp=datetime.now(timezone.utc)
    )

    result = ValidationEngine.validate_report(report)
    assert result.is_valid is True
    assert result.region_status.value == "IN_REGION"
    assert result.timestamp_status.value == "FRESH"
    assert result.completeness.overall_score >= 0.60

def test_out_of_region_gps():
    report = FieldReport(
        report_id="REP-TEST-02",
        latitude=12.97,  # Bangalore (outside NER)
        longitude=77.59,
        text="Traffic issue"
    )

    result = ValidationEngine.validate_report(report)
    assert result.region_status.value == "OUT_OF_REGION"

def test_partial_report_completeness():
    report = FieldReport(
        report_id="REP-TEST-03",
        latitude=26.14,
        longitude=91.73,
        text=None
    )

    result = ValidationEngine.validate_report(report)
    assert result.is_valid is True
    assert "gps" in result.completeness.present_fields
    assert "text" in result.completeness.missing_fields
