import json
import logging
from typing import Dict, Any, Tuple
from sqlalchemy.orm import Session
from app.models.db_models import DBFieldReport
from app.schemas.field_report import FieldReport, ValidationResult
from app.schemas.evidence import EvidenceBundle, TextEvidence, VoiceEvidence
from app.schemas.incident import DisruptionIncident, DuplicateCheckResult
from app.services.validation import ValidationEngine
from app.intelligence.text.nlp_engine import TextIntelligenceEngine
from app.intelligence.voice.stt_engine import VoiceIntelligenceEngine
from app.intelligence.vision.vision_engine import VisionIntelligenceEngine
from app.intelligence.video.video_engine import VideoIntelligenceEngine
from app.intelligence.geospatial.geo_engine import GeospatialIntelligenceEngine
from app.intelligence.fusion.fusion_engine import MultimodalFusionEngine
from app.intelligence.classification.classification_engine import IncidentClassificationEngine
from app.intelligence.severity.severity_engine import SeverityAssessmentEngine
from app.intelligence.accessibility.accessibility_engine import AccessibilityAssessmentEngine
from app.intelligence.duplicate_detection.duplicate_engine import DuplicateDetectionEngine
from app.intelligence.confidence.confidence_engine import ConfidenceEngine
from app.intelligence.active_learning.active_learning_service import ActiveLearningService
from app.services.incident_service import IncidentService
from app.services.alert_service import AlertIntelligenceEngine

logger = logging.getLogger("field_intelligence.ingestion")

class ReportIngestionPipeline:
    def __init__(self):
        self.vision_engine = VisionIntelligenceEngine()
        self.video_engine = VideoIntelligenceEngine(self.vision_engine)
        self.geo_engine = GeospatialIntelligenceEngine()

    def process_report(
        self,
        db: Session,
        report: FieldReport,
        skip_initial_db_write: bool = False,
    ) -> Dict[str, Any]:

        # 1. Store Raw Report in Database (skip if pre-saved in async handler)
        if not skip_initial_db_write:
            db_report = DBFieldReport(
                report_id=report.report_id,
                reporter_id=report.reporter_id,
                timestamp=report.timestamp,
                latitude=report.latitude,
                longitude=report.longitude,
                gps_accuracy_meters=report.gps_accuracy_meters,
                text=report.text,
                voice_url=report.voice_url,
                photo_urls_json=json.dumps(report.photo_urls),
                video_urls_json=json.dumps(report.video_urls),
                selected_incident_type=report.selected_incident_type,
                selected_severity=report.selected_severity,
                accessibility_status=report.accessibility_status,
                metadata_json=json.dumps(report.metadata)
            )
            db.add(db_report)
            db.commit()
        else:
            # Fetch the pre-saved record created by the async API handler
            db_report = db.query(DBFieldReport).filter(
                DBFieldReport.report_id == report.report_id
            ).first()
            if db_report is None:
                # Safety fallback: create if somehow missing
                db_report = DBFieldReport(
                    report_id=report.report_id,
                    reporter_id=report.reporter_id,
                    timestamp=report.timestamp,
                    latitude=report.latitude,
                    longitude=report.longitude,
                    gps_accuracy_meters=report.gps_accuracy_meters,
                    text=report.text,
                    voice_url=report.voice_url,
                    photo_urls_json=json.dumps(report.photo_urls),
                    video_urls_json=json.dumps(report.video_urls),
                    selected_incident_type=report.selected_incident_type,
                    selected_severity=report.selected_severity,
                    accessibility_status=report.accessibility_status,
                    metadata_json=json.dumps(report.metadata)
                )
                db.add(db_report)
                db.commit()

        # 2. Data Validation
        validation: ValidationResult = ValidationEngine.validate_report(report)
        db_report.completeness_score = validation.completeness.overall_score
        db_report.validation_status_json = json.dumps(validation.model_dump(), default=str)
        db.commit()

        # 3. Multimodal Processing
        text_ev = TextIntelligenceEngine.analyze_text(report.text) if report.text else None
        voice_ev = VoiceIntelligenceEngine.process_voice(report.voice_url) if report.voice_url else None
        photo_evs = self.vision_engine.process_photos(report.photo_urls) if report.photo_urls else []
        video_evs = self.video_engine.process_videos(report.video_urls) if report.video_urls else []
        loc_ev = self.geo_engine.get_location_context(report.latitude, report.longitude)

        # 4. Multimodal Evidence Fusion
        bundle: EvidenceBundle = MultimodalFusionEngine.fuse_evidence(
            report.report_id,
            text_ev,
            voice_ev,
            photo_evs,
            video_evs,
            loc_ev
        )

        # 5. Incident Classification
        classification = IncidentClassificationEngine.classify(bundle)

        # 6. Accessibility Assessment (real multi-source engine)
        accessibility_assessment = AccessibilityAssessmentEngine.assess(
            report=report,
            fused_incident_type=bundle.fused_primary_incident_type,
            text_ev=text_ev,
            photo_evs=photo_evs,
            video_evs=video_evs,
        )

        # 6b. Severity Assessment
        severity_assessment = SeverityAssessmentEngine.assess_severity(
            report,
            bundle,
            bundle.text_evidence.road_impact if bundle.text_evidence else None
        )

        # 7. Confidence & Data Quality Engine
        final_confidence, quality_score, factors_inc, factors_red = ConfidenceEngine.compute_quality_and_confidence(
            report, validation, bundle
        )
        bundle.fused_confidence = final_confidence

        # 7b. Active Learning — record uncertain predictions for future retraining
        ActiveLearningService.record_prediction(
            report_id=report.report_id,
            modality="fusion",
            predicted_label=bundle.fused_primary_incident_type,
            raw_scores=bundle.incident_candidates,
            model_name="MultimodalFusionEngine",
            processing_mode=bundle.processing_notes[0] if bundle.processing_notes else "FUSED",
        )

        # 8. Duplicate Detection Engine
        existing_incidents = IncidentService.get_active_incidents(db)
        dup_result: DuplicateCheckResult = DuplicateDetectionEngine.check_duplicate(
            report, bundle, existing_incidents
        )

        # 9. Create New or Merge Existing Incident
        is_new_incident = False
        if dup_result.is_duplicate and dup_result.matching_incident_id:
            incident = IncidentService.merge_with_incident(
                db, report.report_id, dup_result.matching_incident_id, bundle, dup_result
            )
        else:
            is_new_incident = True
            incident = IncidentService.create_incident(
                db,
                report.report_id,
                bundle,
                classification,
                severity_assessment,
                final_confidence,
                quality_score,
                accessibility_assessment=accessibility_assessment,
                data_source=report.data_source.value if hasattr(report.data_source, "value") else str(report.data_source),
            )

        # 10. Alert Intelligence & Deduplication
        triggered_alert = AlertIntelligenceEngine.evaluate_and_trigger_alert(
            db, incident, is_new_incident=is_new_incident
        )

        return {
            "report_id": report.report_id,
            "validation": validation,
            "evidence_bundle": bundle,
            "classification": classification,
            "severity_assessment": severity_assessment,
            "accessibility_assessment": accessibility_assessment,
            "duplicate_result": dup_result,
            "incident": incident,
            "triggered_alert": triggered_alert,
            "confidence_factors": {
                "final_confidence": final_confidence,
                "data_quality_score": quality_score,
                "increasing_factors": factors_inc,
                "reducing_factors": factors_red
            }
        }

pipeline_instance = ReportIngestionPipeline()
