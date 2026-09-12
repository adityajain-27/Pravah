from datetime import datetime, timezone

from field_report_processor.app.multimodal_understanding.validation_confidence import evaluate
from field_report_processor.app.multimodal_understanding.exif_geotag_intelligence import extract
from field_report_processor.app.schemas.field_report import FieldReportCreate


def _multi(text_confidence=0.8, vision_confidence=0.7, conflict=False, coordinates=None):
    return {
        "incident": {
            "final_confidence": 0.8,
            "individual_modality_predictions": {"text": text_confidence, "vision": vision_confidence},
            "conflicting_modalities": ["VISION"] if conflict else [],
        },
        "vision_evidence": {"available": True, "confidence": vision_confidence, "probable_incident": "FLOOD"},
        "geo_evidence": {"coordinates": coordinates, "potential_geo_conflict": False, "provenance": "image_exif" if coordinates else "unavailable"},
    }


def test_matching_text_and_image_score_higher_than_conflict():
    report = FieldReportCreate(
        report_id="r-1", text="Road is submerged in flood water", image_path="report.jpg",
        latitude=26.14, longitude=91.73, timestamp=datetime.now(timezone.utc),
    )
    matching = evaluate(report, _multi())
    conflicting = evaluate(report, _multi(conflict=True))
    assert matching["score"] > conflicting["score"]
    assert matching["text_image_consistency"]["score"] == 1.0


def test_image_without_incident_evidence_does_not_confirm_report():
    report = FieldReportCreate(report_id="r-2", image_path="report.jpg", timestamp=datetime.now(timezone.utc))
    multi = _multi(text_confidence=None, vision_confidence=0.2)
    multi["vision_evidence"]["probable_incident"] = "OTHER"
    score = evaluate(report, multi)
    assert score["contributions"]["image_extraction"] <= 0.04


def test_exif_location_is_an_explainable_location_signal():
    report = FieldReportCreate(report_id="r-3", text="flooded road", timestamp=datetime.now(timezone.utc))
    score = evaluate(report, _multi(vision_confidence=None, coordinates=(26.14, 91.73)))
    assert score["signals"]["has_valid_location"] is True
    assert score["signals"]["exif_coordinate_source"] is True


def test_corrupted_image_metadata_is_safe(tmp_path):
    corrupt = tmp_path / "not-an-image.jpg"
    corrupt.write_bytes(b"not an image")
    metadata = extract(str(corrupt), (26.14, 91.73))
    assert metadata["coordinates"] is None
    assert metadata["error"] == "image_metadata_unavailable"
