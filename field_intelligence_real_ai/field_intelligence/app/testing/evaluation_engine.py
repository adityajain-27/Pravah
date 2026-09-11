"""Repeatable end-to-end evaluation harness for Feature 1.

The harness is intentionally ground-truth driven: labels come from the test
manifest, never from filenames or model predictions. Every sample is sent
through the same ReportIngestionPipeline used by the API.
"""
from __future__ import annotations

import importlib.util
import json
import os
import time
import uuid
from pathlib import Path
from statistics import mean
from typing import Any, Dict, Iterable, List, Optional

from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config import settings
from app.schemas.field_report import FieldReport
from app.models.db_models import DBFieldReport
from app.services.ingestion import pipeline_instance


class ExpectedResult(BaseModel):
    incident_type: Optional[str] = None
    accessibility_status: Optional[str] = None
    minimum_confidence: Optional[float] = None
    expected_processing_success: bool = True


class EvaluationSample(BaseModel):
    sample_id: str
    report: FieldReport
    expected: ExpectedResult = Field(default_factory=ExpectedResult)
    notes: Optional[str] = None


class SampleResult(BaseModel):
    sample_id: str
    pipeline_success: bool
    passed: bool
    latency_ms: float
    predicted_incident_type: Optional[str] = None
    predicted_accessibility_status: Optional[str] = None
    confidence: Optional[float] = None
    incident_correct: Optional[bool] = None
    accessibility_correct: Optional[bool] = None
    confidence_requirement_met: Optional[bool] = None
    error: Optional[str] = None
    modalities: Dict[str, Any] = Field(default_factory=dict)


class EvaluationSummary(BaseModel):
    total_samples: int
    pipeline_success_rate: float
    overall_pass_rate: float
    incident_accuracy: Optional[float] = None
    accessibility_accuracy: Optional[float] = None
    average_confidence: Optional[float] = None
    average_latency_ms: float = 0.0
    modality_coverage: Dict[str, int] = Field(default_factory=dict)
    unavailable_modalities: Dict[str, int] = Field(default_factory=dict)


class EvaluationReport(BaseModel):
    generated_at_unix: float
    summary: EvaluationSummary
    results: List[SampleResult]


class Feature1EvaluationEngine:
    @staticmethod
    def self_check() -> Dict[str, Any]:
        """Expose environment capability without pretending optional AI is active."""
        torch_vision_path = settings.VISION_MODEL_PATH or os.path.join("data", "models", "vision_model.pth")
        sklearn_vision_path = os.path.join("data", "models", "vision_classifier.joblib")
        sklearn_text_path = settings.NLP_MODEL_PATH or os.path.join("data", "models", "text_classifier.joblib")
        return {
            "project": settings.PROJECT_NAME,
            "providers": {
                "nlp": settings.NLP_PROVIDER,
                "stt": settings.STT_PROVIDER,
                "vision": settings.VISION_PROVIDER,
                "geo": settings.GEO_PROVIDER,
            },
            "real_ai_enabled": settings.ENABLE_REAL_AI,
            "dependencies": {
                "torch": importlib.util.find_spec("torch") is not None,
                "torchvision": importlib.util.find_spec("torchvision") is not None,
                "whisper": importlib.util.find_spec("whisper") is not None,
                "cv2": importlib.util.find_spec("cv2") is not None,
                "transformers": importlib.util.find_spec("transformers") is not None,
                "spacy": importlib.util.find_spec("spacy") is not None,
                "sklearn": importlib.util.find_spec("sklearn") is not None,
                "joblib": importlib.util.find_spec("joblib") is not None,
            },
            "models": {
                # Active by default (VISION_PROVIDER=sklearn_ml / NLP_PROVIDER=sklearn_ml):
                "sklearn_text_classifier_path": sklearn_text_path,
                "sklearn_text_classifier_present": os.path.exists(sklearn_text_path),
                "sklearn_vision_classifier_path": sklearn_vision_path,
                "sklearn_vision_classifier_present": os.path.exists(sklearn_vision_path),
                # Optional upgrade path (requires VISION_PROVIDER=real + a PyTorch/GPU env):
                "torch_vision_checkpoint_path": torch_vision_path,
                "torch_vision_checkpoint_present": os.path.exists(torch_vision_path),
                "stt_model_path": settings.STT_MODEL_PATH or None,
                "stt_model_path_present": bool(settings.STT_MODEL_PATH and os.path.exists(settings.STT_MODEL_PATH)),
            },
            "integrity_rules": {
                "filename_inference": "DISABLED",
                "random_weight_vision_inference": "DISABLED",
                "synthetic_video_incident_inference": "DISABLED",
                "unavailable_modality_excluded_from_fusion": True,
                "missing_model_falls_back_to_rule_based_and_says_so": True,
            },
            "honesty_notes": [
                "NLP and Vision run on real trained scikit-learn models by default "
                "(TF-IDF+LinearSVC text classifier; OpenCV-feature+RandomForest vision "
                "classifier). See data/models/*_meta.json for held-out test accuracy.",
                "STT (voice) remains a mock provider — real transcription (e.g. Whisper) "
                "needs a model download not available in this offline environment.",
                "The vision classifier was trained on a synthetic baseline image set; "
                "accuracy on real field photos requires retraining on real labeled images "
                "via training/train_vision_classifier.py (see that file's docstring).",
            ],
        }

    @staticmethod
    def load_manifest(path: str | Path) -> List[EvaluationSample]:
        path = Path(path)
        samples: List[EvaluationSample] = []
        with path.open("r", encoding="utf-8") as fh:
            for line_no, raw in enumerate(fh, start=1):
                raw = raw.strip()
                if not raw or raw.startswith("#"):
                    continue
                try:
                    samples.append(EvaluationSample.model_validate(json.loads(raw)))
                except Exception as exc:
                    raise ValueError(f"Invalid manifest line {line_no}: {exc}") from exc
        return samples

    @classmethod
    def evaluate(cls, db: Session, samples: Iterable[EvaluationSample]) -> EvaluationReport:
        results: List[SampleResult] = []
        coverage = {"text": 0, "voice": 0, "photo": 0, "video": 0, "gps": 0}
        unavailable = {"voice": 0, "photo": 0, "video": 0}

        for sample in samples:
            report = sample.report
            # Evaluation runs should be repeatable even when the API uses a
            # persistent database that already contains this report_id.
            if db.query(DBFieldReport).filter(DBFieldReport.report_id == report.report_id).first() is not None:
                report = report.model_copy(update={
                    "report_id": f"{report.report_id}-EVAL-{uuid.uuid4().hex[:8]}"
                })
            if report.text:
                coverage["text"] += 1
            if report.voice_url:
                coverage["voice"] += 1
            if report.photo_urls:
                coverage["photo"] += 1
            if report.video_urls:
                coverage["video"] += 1
            if report.latitude is not None and report.longitude is not None:
                coverage["gps"] += 1

            started = time.perf_counter()
            try:
                result = pipeline_instance.process_report(db, report)
                latency = round((time.perf_counter() - started) * 1000, 2)
                bundle = result["evidence_bundle"]
                incident = result["incident"]

                predicted_type = incident.primary_incident_type.value
                predicted_accessibility = incident.accessibility_status.value
                confidence = float(result["confidence_factors"]["final_confidence"])

                incident_correct = (
                    predicted_type == sample.expected.incident_type
                    if sample.expected.incident_type else None
                )
                accessibility_correct = (
                    predicted_accessibility == sample.expected.accessibility_status
                    if sample.expected.accessibility_status else None
                )
                confidence_ok = (
                    confidence >= sample.expected.minimum_confidence
                    if sample.expected.minimum_confidence is not None else None
                )

                checks = [x for x in (incident_correct, accessibility_correct, confidence_ok) if x is not None]
                passed = all(checks) if checks else True
                if not sample.expected.expected_processing_success:
                    passed = False

                modalities = {
                    "voice_mode": bundle.voice_evidence.processing_mode if bundle.voice_evidence else None,
                    "photo_modes": [p.processing_mode for p in bundle.photo_evidences],
                    "video_modes": [v.processing_mode for v in bundle.video_evidences],
                    "location_status": bundle.location_evidence.location_status if bundle.location_evidence else None,
                    "active_fusion_weights": bundle.fusion_weights_applied,
                }
                for mode in modalities["photo_modes"]:
                    if mode == "MODEL_UNAVAILABLE":
                        unavailable["photo"] += 1
                for mode in modalities["video_modes"]:
                    if mode == "MODEL_UNAVAILABLE":
                        unavailable["video"] += 1
                if modalities["voice_mode"] in {"MOCK", "FALLBACK_TO_MOCK", "MODEL_UNAVAILABLE"}:
                    unavailable["voice"] += 1

                results.append(SampleResult(
                    sample_id=sample.sample_id,
                    pipeline_success=True,
                    passed=passed,
                    latency_ms=latency,
                    predicted_incident_type=predicted_type,
                    predicted_accessibility_status=predicted_accessibility,
                    confidence=confidence,
                    incident_correct=incident_correct,
                    accessibility_correct=accessibility_correct,
                    confidence_requirement_met=confidence_ok,
                    modalities=modalities,
                ))
            except Exception as exc:
                # Keep one broken sample from poisoning the transaction for all
                # subsequent samples in the same evaluation run.
                try:
                    db.rollback()
                except Exception:
                    pass
                latency = round((time.perf_counter() - started) * 1000, 2)
                results.append(SampleResult(
                    sample_id=sample.sample_id,
                    pipeline_success=False,
                    passed=not sample.expected.expected_processing_success,
                    latency_ms=latency,
                    error=f"{type(exc).__name__}: {exc}",
                ))

        total = len(results)
        successes = [r for r in results if r.pipeline_success]
        passed = [r for r in results if r.passed]
        incident_checks = [r.incident_correct for r in results if r.incident_correct is not None]
        access_checks = [r.accessibility_correct for r in results if r.accessibility_correct is not None]
        confidences = [r.confidence for r in results if r.confidence is not None]

        summary = EvaluationSummary(
            total_samples=total,
            pipeline_success_rate=round(len(successes) / total, 4) if total else 0.0,
            overall_pass_rate=round(len(passed) / total, 4) if total else 0.0,
            incident_accuracy=round(sum(incident_checks) / len(incident_checks), 4) if incident_checks else None,
            accessibility_accuracy=round(sum(access_checks) / len(access_checks), 4) if access_checks else None,
            average_confidence=round(mean(confidences), 4) if confidences else None,
            average_latency_ms=round(mean([r.latency_ms for r in results]), 2) if results else 0.0,
            modality_coverage=coverage,
            unavailable_modalities=unavailable,
        )
        return EvaluationReport(generated_at_unix=time.time(), summary=summary, results=results)
