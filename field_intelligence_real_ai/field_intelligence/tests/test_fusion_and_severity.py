from app.schemas.field_report import FieldReport
from app.intelligence.text.nlp_engine import TextIntelligenceEngine
from app.intelligence.vision.vision_engine import VisionIntelligenceEngine
from app.intelligence.geospatial.geo_engine import GeospatialIntelligenceEngine
from app.intelligence.fusion.fusion_engine import MultimodalFusionEngine
from app.intelligence.severity.severity_engine import SeverityAssessmentEngine
from app.schemas.incident import SeverityLevel, AccessibilityStatus

def test_multimodal_fusion():
    text_ev = TextIntelligenceEngine.analyze_text("Landslide blocking NH-13")
    vision_engine = VisionIntelligenceEngine()
    photo_evs = vision_engine.process_photos(["/data/media/landslide_debris.jpg"])
    geo_engine = GeospatialIntelligenceEngine()
    loc_ev = geo_engine.get_location_context(27.58, 91.86)

    bundle = MultimodalFusionEngine.fuse_evidence(
        report_id="REP-FUSION-01",
        text_ev=text_ev,
        voice_ev=None,
        photo_evs=photo_evs,
        video_evs=[],
        location_ev=loc_ev
    )

    assert bundle.fused_primary_incident_type == "LANDSLIDE"
    assert bundle.fused_confidence > 0.30
    assert len(bundle.fusion_explanation) >= 2

def test_explainable_severity():
    report = FieldReport(
        report_id="REP-SEV-01",
        latitude=27.58,
        longitude=91.86,
        selected_severity="CRITICAL",
        text="Heavy landslide blocking highway completely."
    )
    text_ev = TextIntelligenceEngine.analyze_text(report.text)
    geo_engine = GeospatialIntelligenceEngine()
    loc_ev = geo_engine.get_location_context(report.latitude, report.longitude)

    bundle = MultimodalFusionEngine.fuse_evidence("REP-SEV-01", text_ev, None, [], [], loc_ev)
    severity_assessment = SeverityAssessmentEngine.assess_severity(
        report, bundle, AccessibilityStatus.COMPLETELY_BLOCKED
    )

    assert severity_assessment.overall_severity == SeverityLevel.CRITICAL
    assert len(severity_assessment.why_this_severity) >= 2
