from app.intelligence.fusion.fusion_engine import MultimodalFusionEngine
from app.intelligence.text.nlp_engine import TextIntelligenceEngine
from app.schemas.evidence import VideoEvidence, VisionEvidence
from app.testing.evaluation_engine import (
    EvaluationSample,
    ExpectedResult,
    Feature1EvaluationEngine,
)
from app.schemas.field_report import FieldReport


def test_unavailable_media_does_not_consume_fusion_weight():
    text = TextIntelligenceEngine.analyze_text("Landslide completely blocked the road")
    photo = VisionEvidence(
        photo_url="missing.jpg",
        processing_mode="MODEL_UNAVAILABLE",
        confidence=0.0,
    )
    video = VideoEvidence(
        video_url="missing.mp4",
        processing_mode="MODEL_UNAVAILABLE",
        confidence=0.0,
    )

    bundle = MultimodalFusionEngine.fuse_evidence(
        "REP-INTEGRITY", text, None, [photo], [video], None
    )
    assert bundle.fused_primary_incident_type == "LANDSLIDE"
    assert "text" in bundle.fusion_weights_applied
    assert "photo" not in bundle.fusion_weights_applied
    assert "video" not in bundle.fusion_weights_applied
    assert bundle.modality_predictions == {"text": "LANDSLIDE"}


def test_feature1_evaluation_engine_runs_full_pipeline(db):
    sample = EvaluationSample(
        sample_id="EVAL-UNIT-001",
        report=FieldReport(
            report_id="EVAL-UNIT-001",
            latitude=27.58,
            longitude=91.86,
            text="Heavy rainfall caused a landslide. Mud and rocks completely blocked the road and vehicles are unable to pass.",
            accessibility_status="COMPLETELY_BLOCKED",
            metadata={"evaluation": True},
        ),
        expected=ExpectedResult(
            incident_type="LANDSLIDE",
            accessibility_status="COMPLETELY_BLOCKED",
            minimum_confidence=0.3,
        ),
    )
    report = Feature1EvaluationEngine.evaluate(db, [sample])
    assert report.summary.total_samples == 1
    assert report.summary.pipeline_success_rate == 1.0
    assert report.summary.incident_accuracy == 1.0
    assert report.summary.accessibility_accuracy == 1.0
    assert report.results[0].passed is True


def test_self_check_exposes_integrity_rules():
    status = Feature1EvaluationEngine.self_check()
    assert status["integrity_rules"]["filename_inference"] == "DISABLED"
    assert status["integrity_rules"]["random_weight_vision_inference"] == "DISABLED"
