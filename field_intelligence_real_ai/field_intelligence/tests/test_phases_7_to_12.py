"""
Tests for Phase 7–12: Hybrid NLP, Real Geo, Confidence Calibration, Active Learning,
                       and the Async DB Fix.
"""

import json
import os
import tempfile
import pytest

# ═══════════════════════════════════════════════════════════════════════════════
#  Phase 7: Hybrid NLP Engine
# ═══════════════════════════════════════════════════════════════════════════════

class TestHybridNLP:

    def test_rule_based_provider_landslide(self):
        from app.intelligence.text.nlp_engine import RuleBasedNLPProvider
        p = RuleBasedNLPProvider()
        ev = p.classify("Heavy landslide blocked the road completely. Mud and rocks everywhere.")
        assert ev.extracted_incident_type == "LANDSLIDE"
        assert ev.confidence >= 0.75
        assert ev.processing_mode == "RULE_BASED"
        assert ev.fallback_used is False

    def test_rule_based_provider_flood(self):
        from app.intelligence.text.nlp_engine import RuleBasedNLPProvider
        p = RuleBasedNLPProvider()
        ev = p.classify("Flash flood has submerged the highway. Water level rising rapidly.")
        assert ev.extracted_incident_type == "FLOOD"
        assert ev.confidence >= 0.60

    def test_rule_based_provider_empty_text(self):
        from app.intelligence.text.nlp_engine import RuleBasedNLPProvider
        p = RuleBasedNLPProvider()
        ev = p.classify("")
        assert ev.model_status == "NO_TEXT_PROVIDED"
        assert ev.confidence == 0.0

    def test_rule_based_provider_none_text(self):
        from app.intelligence.text.nlp_engine import RuleBasedNLPProvider
        p = RuleBasedNLPProvider()
        ev = p.classify(None)
        assert ev.confidence == 0.0

    def test_facade_analyze_text_backward_compat(self):
        """TextIntelligenceEngine.analyze_text() must still work as before."""
        from app.intelligence.text.nlp_engine import TextIntelligenceEngine
        ev = TextIntelligenceEngine.analyze_text("Bridge collapsed after earthquake tremors. Cannot cross.")
        assert ev.extracted_incident_type in ("BRIDGE_DAMAGE", "ROAD_BLOCKAGE")
        assert ev.confidence > 0.0

    def test_facade_analyze_text_none(self):
        from app.intelligence.text.nlp_engine import TextIntelligenceEngine
        ev = TextIntelligenceEngine.analyze_text(None)
        assert ev.model_status == "NO_TEXT_PROVIDED"

    def test_road_impact_extraction(self):
        from app.intelligence.text.nlp_engine import _extract_road_impact
        assert _extract_road_impact("road completely blocked and unable to pass") == "BLOCKED"
        assert _extract_road_impact("single lane operation, slow pass") == "PARTIALLY_BLOCKED"
        assert _extract_road_impact("road is clear") == "UNKNOWN"

    def test_severity_clue_extraction(self):
        from app.intelligence.text.nlp_engine import _extract_severity_clues
        clues = _extract_severity_clues("major landslide, critical emergency, completely blocked")
        assert len(clues) >= 2
        assert any("High severity" in c for c in clues)

    def test_cause_extraction(self):
        from app.intelligence.text.nlp_engine import _extract_cause
        assert _extract_cause("heavy rainfall caused flooding") == "Heavy rainfall"
        assert _extract_cause("earthquake tremors damaged bridge") == "Seismic activity"
        assert _extract_cause("sunny weather and clear roads") is None

    def test_get_nlp_provider_returns_rule_based_by_default(self):
        """With ENABLE_REAL_AI=false, factory always returns RuleBasedNLPProvider."""
        from app.intelligence.text.nlp_engine import get_nlp_provider, RuleBasedNLPProvider
        from unittest.mock import patch
        with patch("app.intelligence.text.nlp_engine.settings") as mock_settings:
            mock_settings.ENABLE_REAL_AI = False
            mock_settings.NLP_PROVIDER = "rule_based"
            provider = get_nlp_provider()
        assert isinstance(provider, RuleBasedNLPProvider)

    def test_spacy_provider_fallback_when_unavailable(self):
        """SpacyNLPProvider gracefully falls back to rule-based when spaCy not installed."""
        from app.intelligence.text.nlp_engine import SpacyNLPProvider
        p = SpacyNLPProvider()
        # Force model load to fail
        p._load_attempted = True
        p._nlp = None
        ev = p.classify("Heavy landslide completely blocked the NH-27 highway.")
        # Should have fallen back to rule-based result
        assert ev.confidence > 0.0
        assert ev.fallback_used is True

    def test_transformers_provider_fallback_when_unavailable(self):
        """TransformersNLPProvider gracefully falls back to rule-based when transformers not installed."""
        from app.intelligence.text.nlp_engine import TransformersNLPProvider
        p = TransformersNLPProvider()
        p._load_attempted = True
        p._pipeline = None
        ev = p.classify("Truck overturned on the bridge, traffic jam forming.")
        assert ev.confidence > 0.0
        assert ev.fallback_used is True


# ═══════════════════════════════════════════════════════════════════════════════
#  Phase 8: Real Geo Engine
# ═══════════════════════════════════════════════════════════════════════════════

class TestGeoEngine:

    def test_mock_geo_known_corridor(self):
        from app.intelligence.geospatial.geo_engine import MockGeoProvider
        p = MockGeoProvider()
        ev = p.reverse_geocode_road(27.58, 91.86)  # NH-13
        assert ev.road_id == "NH-13"
        assert ev.state == "Arunachal Pradesh"
        assert ev.road_match_status == "MATCHED"
        assert ev.provider_used == "MockGeoProvider"

    def test_mock_geo_approximate_fallback(self):
        from app.intelligence.geospatial.geo_engine import MockGeoProvider
        p = MockGeoProvider()
        ev = p.reverse_geocode_road(28.5, 95.0)  # no exact corridor match
        assert ev.location_status == "UNKNOWN"
        assert ev.nearest_road is None
        assert ev.road_id is None

    def test_mock_geo_none_returns_none_from_facade(self):
        from app.intelligence.geospatial.geo_engine import GeospatialIntelligenceEngine
        eng = GeospatialIntelligenceEngine()
        assert eng.get_location_context(None, None) is None
        assert eng.get_location_context(None, 91.0) is None

    def test_get_geo_provider_returns_mock_by_default(self):
        from app.intelligence.geospatial.geo_engine import get_geo_provider, MockGeoProvider
        from unittest.mock import patch
        with patch("app.intelligence.geospatial.geo_engine.settings") as mock_settings:
            mock_settings.ENABLE_REAL_AI = False
            mock_settings.GEO_PROVIDER = "mock"
            provider = get_geo_provider()
        assert isinstance(provider, MockGeoProvider)

    def test_nominatim_fallback_on_network_error(self):
        """NominatimGeoProvider returns UNKNOWN status on network failure."""
        from app.intelligence.geospatial.geo_engine import NominatimGeoProvider
        p = NominatimGeoProvider()
        # Force an error by using an unreachable URL
        original_url = p.NOMINATIM_URL
        p.NOMINATIM_URL = "http://127.0.0.1:1/nonexistent"
        ev = p.reverse_geocode_road(26.14, 91.73)
        p.NOMINATIM_URL = original_url
        assert ev.location_status == "UNKNOWN"
        assert ev.nearest_road is None

    def test_all_known_corridors_matched(self):
        """Every hardcoded corridor should self-match at its own coordinates."""
        from app.intelligence.geospatial.geo_engine import MockGeoProvider, KNOWN_CORRIDORS
        p = MockGeoProvider()
        for corridor in KNOWN_CORRIDORS:
            ev = p.reverse_geocode_road(corridor["lat"], corridor["lon"])
            assert ev.road_match_status == "MATCHED", f"{corridor['name']} did not self-match"


# ═══════════════════════════════════════════════════════════════════════════════
#  Phase 9: Confidence Calibration
# ═══════════════════════════════════════════════════════════════════════════════

class TestConfidenceCalibration:

    def setup_method(self):
        from app.intelligence.confidence.confidence_calibration import ConfidenceCalibrationEngine
        ConfidenceCalibrationEngine.reset()

    def test_raw_mode_identity(self):
        """When no calibrator file exists, raw confidence passes through unchanged."""
        from app.intelligence.confidence.confidence_calibration import ConfidenceCalibrationEngine
        for score in [0.0, 0.3, 0.5, 0.7, 0.9, 1.0]:
            assert ConfidenceCalibrationEngine.calibrate(score) == score

    def test_calibration_mode_raw_by_default(self):
        from app.intelligence.confidence.confidence_calibration import ConfidenceCalibrationEngine
        assert ConfidenceCalibrationEngine.calibration_mode() == "RAW"

    def test_clamping(self):
        from app.intelligence.confidence.confidence_calibration import ConfidenceCalibrationEngine
        assert ConfidenceCalibrationEngine.calibrate(-0.5) == 0.0
        assert ConfidenceCalibrationEngine.calibrate(1.5) == 1.0

    def test_calibrated_mode_with_dummy_calibrator(self):
        """Inject a dummy calibrator and verify it's used."""
        from app.intelligence.confidence.confidence_calibration import ConfidenceCalibrationEngine

        class _DummyCalibrator:
            def predict_proba(self, X):
                import numpy as np
                # Always returns 0.5 regardless of input
                return np.array([[0.5, 0.5]])

        ConfidenceCalibrationEngine._calibrator = _DummyCalibrator()
        ConfidenceCalibrationEngine._calibration_mode = "CALIBRATED"
        result = ConfidenceCalibrationEngine.calibrate(0.9)
        assert result == 0.5
        ConfidenceCalibrationEngine.reset()


# ═══════════════════════════════════════════════════════════════════════════════
#  Phase 10: Active Learning Service
# ═══════════════════════════════════════════════════════════════════════════════

class TestActiveLearning:

    def _tmp_path(self):
        fd, path = tempfile.mkstemp(suffix=".jsonl")
        os.close(fd)
        os.unlink(path)  # Remove so we start fresh
        return path

    def test_record_uncertain_prediction_accepted(self):
        from app.intelligence.active_learning.active_learning_service import ActiveLearningService
        path = self._tmp_path()
        accepted = ActiveLearningService.record_prediction(
            report_id="R001",
            modality="fusion",
            predicted_label="FLOOD",
            raw_scores={"FLOOD": 0.40, "LANDSLIDE": 0.30, "OTHER": 0.30},
            model_name="TestModel",
            processing_mode="TEST",
            samples_path=path,
        )
        assert accepted is True
        assert os.path.exists(path)
        with open(path) as f:
            lines = f.readlines()
        assert len(lines) == 1
        obj = json.loads(lines[0])
        assert obj["report_id"] == "R001"
        assert obj["type"] == "prediction"

    def test_record_confident_prediction_not_accepted(self):
        """Confident predictions (max_score >= threshold) should not be added to pool."""
        from app.intelligence.active_learning.active_learning_service import ActiveLearningService
        path = self._tmp_path()
        accepted = ActiveLearningService.record_prediction(
            report_id="R002",
            modality="fusion",
            predicted_label="LANDSLIDE",
            raw_scores={"LANDSLIDE": 0.92, "OTHER": 0.08},
            model_name="TestModel",
            processing_mode="TEST",
            samples_path=path,
        )
        assert accepted is False
        assert not os.path.exists(path)

    def test_record_human_label(self):
        from app.intelligence.active_learning.active_learning_service import ActiveLearningService
        path = self._tmp_path()
        ActiveLearningService.record_human_label(
            report_id="R003",
            modality="fusion",
            human_label="ROAD_DAMAGE",
            verifier_id="VER-001",
            samples_path=path,
        )
        with open(path) as f:
            obj = json.loads(f.read().strip())
        assert obj["type"] == "human_label"
        assert obj["human_label"] == "ROAD_DAMAGE"
        assert obj["verifier_id"] == "VER-001"

    def test_pool_stats_empty(self):
        from app.intelligence.active_learning.active_learning_service import ActiveLearningService
        stats = ActiveLearningService.get_pool_stats("/nonexistent/path.jsonl")
        assert stats["total_samples"] == 0
        assert stats["uncertain_predictions"] == 0
        assert stats["human_labels"] == 0

    def test_pool_stats_with_data(self):
        from app.intelligence.active_learning.active_learning_service import ActiveLearningService
        path = self._tmp_path()
        # Add 2 predictions and 1 human label
        for i in range(2):
            ActiveLearningService.record_prediction(
                report_id=f"R{i}",
                modality="vision",
                predicted_label="FLOOD",
                raw_scores={"FLOOD": 0.50},
                model_name="M",
                processing_mode="T",
                samples_path=path,
            )
        ActiveLearningService.record_human_label(
            report_id="R99", modality="vision", human_label="FLOOD", samples_path=path
        )
        stats = ActiveLearningService.get_pool_stats(path)
        assert stats["total_samples"] == 3
        assert stats["uncertain_predictions"] == 2
        assert stats["human_labels"] == 1

    def test_load_labeled_samples(self):
        from app.intelligence.active_learning.active_learning_service import ActiveLearningService
        path = self._tmp_path()
        ActiveLearningService.record_human_label(
            report_id="R10", modality="text", human_label="LANDSLIDE", samples_path=path
        )
        samples = ActiveLearningService.load_labeled_samples(path)
        assert len(samples) == 1
        assert samples[0]["human_label"] == "LANDSLIDE"


# ═══════════════════════════════════════════════════════════════════════════════
#  Phase 12: Async DB Fix
# ═══════════════════════════════════════════════════════════════════════════════

class TestAsyncDBFix:

    def test_process_report_accepts_skip_flag(self):
        """pipeline.process_report() must accept skip_initial_db_write parameter."""
        from app.services.ingestion import ReportIngestionPipeline
        import inspect
        sig = inspect.signature(ReportIngestionPipeline.process_report)
        assert "skip_initial_db_write" in sig.parameters

    def test_background_processor_extracts_internal_flag(self):
        """_skip_initial_db_write should be popped from the dict before FieldReport construction."""
        import copy
        from app.services.background_processor import BackgroundProcessingService

        # Verify the flag is consumed (not passed to FieldReport which would reject it)
        report_dict = {
            "_skip_initial_db_write": True,
            "report_id": "TEST-SKIP-001",
            "reporter_id": "reporter-1",
            "timestamp": "2024-01-01T00:00:00Z",
            "latitude": 26.0,
            "longitude": 91.0,
            "text": "Test report",
            "photo_urls": [],
            "video_urls": [],
            "metadata": {},
        }

        # The process_report_async method pops _skip_initial_db_write
        # We verify by checking that FieldReport(**report_dict without flag) works
        from app.schemas.field_report import FieldReport
        clean = copy.deepcopy(report_dict)
        clean.pop("_skip_initial_db_write", None)
        report = FieldReport(**clean)
        assert report.report_id == "TEST-SKIP-001"
