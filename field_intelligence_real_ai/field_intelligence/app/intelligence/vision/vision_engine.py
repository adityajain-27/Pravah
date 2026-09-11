"""
Vision Provider Architecture (GAP 7)
======================================
Replaces filename-based incident detection with a proper provider pattern.

Provider hierarchy:
  VisionProvider (ABC)
    └── MockVisionProvider        ← neutral result, NOT filename-based
    └── RuleBasedVisionProvider   ← uses image pixel stats (blur, brightness, etc.)
    └── RealVisionProvider        ← loads trained model if available

Supported detection categories:
  LANDSLIDE | FLOOD | ROAD_BLOCKAGE | ROAD_DAMAGE | FALLEN_TREE | BRIDGE_DAMAGE | VEHICLE_CONGESTION

Image quality checks:
  blur | brightness | resolution | corruption
Low-quality images reduce confidence rather than fail outright.
"""
import io
import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import List, Optional, Tuple

from app.config import settings
from app.schemas.evidence import (
    VisionEvidence, DetectedIncident, ImageQualityMetrics
)

logger = logging.getLogger("field_intelligence.vision")


@dataclass
class VisionResult:
    """Raw output from a vision provider."""
    detected_incidents: List[DetectedIncident] = field(default_factory=list)
    detected_objects: List[str] = field(default_factory=list)
    severity_indicators: List[str] = field(default_factory=list)
    image_quality: ImageQualityMetrics = field(default_factory=ImageQualityMetrics)
    model_name: str = "unknown"
    model_version: str = "1.0"
    processing_mode: str = "UNKNOWN"
    fallback_used: bool = False
    failed: bool = False
    failure_reason: Optional[str] = None

    @property
    def top_incident(self) -> Optional[DetectedIncident]:
        if not self.detected_incidents:
            return None
        return max(self.detected_incidents, key=lambda d: d.confidence)


class VisionProvider(ABC):
    """Abstract interface for vision providers."""

    @abstractmethod
    def analyze(self, image_path_or_url: str, image_bytes: Optional[bytes] = None) -> VisionResult:
        """
        Analyze an image.
        Must not raise exceptions — return failed=True on error.
        image_bytes is provided when the file is already in memory (upload flow).
        """
        pass

    @property
    @abstractmethod
    def provider_name(self) -> str:
        pass

    def is_available(self) -> bool:
        return True


class MockVisionProvider(VisionProvider):
    """
    Mock vision provider for development/testing.
    Returns a neutral result — does NOT infer anything from filename.
    """

    @property
    def provider_name(self) -> str:
        return "MockVisionProvider"

    def analyze(self, image_path_or_url: str, image_bytes: Optional[bytes] = None) -> VisionResult:
        return VisionResult(
            detected_incidents=[],
            detected_objects=[],
            severity_indicators=[],
            image_quality=ImageQualityMetrics(overall_quality=0.5),
            model_name=self.provider_name,
            model_version="1.0",
            processing_mode="MOCK",
            fallback_used=False,
        )


class RuleBasedVisionProvider(VisionProvider):
    """
    Rule-based vision analysis using actual image pixel statistics.
    When real image bytes are available: computes blur (Laplacian variance),
    brightness (mean luminance), resolution check.
    Does NOT attempt incident classification from filenames.
    When no trained vision model is available, returns MODEL_UNAVAILABLE.
    """

    @property
    def provider_name(self) -> str:
        return "RuleBasedVisionProvider"

    def analyze(self, image_path_or_url: str, image_bytes: Optional[bytes] = None) -> VisionResult:
        quality = ImageQualityMetrics()

        # Attempt to assess real image quality if bytes are available
        if image_bytes:
            quality = self._assess_quality(image_bytes)
        elif image_path_or_url and not image_path_or_url.startswith("http"):
            try:
                with open(image_path_or_url, "rb") as f:
                    quality = self._assess_quality(f.read())
            except Exception:
                pass  # No quality data available

        if quality.is_corrupted:
            return VisionResult(
                image_quality=quality,
                model_name=self.provider_name,
                model_version="1.0",
                processing_mode="MODEL_UNAVAILABLE",
                failed=True,
                failure_reason="Image appears corrupted or unreadable",
            )

        return VisionResult(
            detected_incidents=[],
            detected_objects=[],
            severity_indicators=[],
            image_quality=quality,
            model_name=self.provider_name,
            model_version="1.0",
            processing_mode="MODEL_UNAVAILABLE",
            fallback_used=True,
            failed=False,
            failure_reason="No trained vision model available for classification",
        )

    def _assess_quality(self, image_bytes: bytes) -> ImageQualityMetrics:
        """Assess image quality using pixel statistics."""
        try:
            from PIL import Image
            import io as _io

            img = Image.open(_io.BytesIO(image_bytes))
            if img.mode not in ("RGB", "L", "RGBA"):
                img = img.convert("RGB")

            width, height = img.size
            resolution_ok = width >= 320 and height >= 240

            # Brightness
            grayscale = img.convert("L")
            pixels = list(grayscale.getdata())
            mean_brightness = sum(pixels) / len(pixels) if pixels else 128
            brightness_score = 1.0 - abs(mean_brightness - 128) / 128

            # Blur estimation via Laplacian variance (simple version)
            try:
                import numpy as np
                gray_arr = np.array(grayscale, dtype=float)
                laplacian = (
                    gray_arr[:-2, 1:-1] + gray_arr[2:, 1:-1] +
                    gray_arr[1:-1, :-2] + gray_arr[1:-1, 2:] -
                    4 * gray_arr[1:-1, 1:-1]
                )
                blur_score = min(float(laplacian.var()) / 500.0, 1.0)
            except ImportError:
                blur_score = 0.7  # Cannot assess without numpy

            overall = (blur_score * 0.5 + brightness_score * 0.3 + (1.0 if resolution_ok else 0.5) * 0.2)

            return ImageQualityMetrics(
                blur_score=round(blur_score, 2),
                brightness_score=round(brightness_score, 2),
                resolution_adequate=resolution_ok,
                is_corrupted=False,
                overall_quality=round(overall, 2),
            )
        except Exception:
            return ImageQualityMetrics(
                is_corrupted=True,
                overall_quality=0.0,
            )


import os
import time
from app.media.resolver import MediaResolver


CLASSES = [
    "LANDSLIDE",
    "FLOOD",
    "ROAD_BLOCKAGE",
    "ROAD_DAMAGE",
    "FALLEN_TREE",
    "NORMAL_ROAD",
]


class RealVisionProvider(VisionProvider):
    """
    Real Vision Provider using deep learning model inference (PyTorch/torchvision).
    Inspects actual image pixels and outputs multi-class predictions.
    Falls back to RuleBasedVisionProvider if model file is not found or fails.
    """

    def __init__(self):
        self._model = None
        self._load_attempted = False
        self.model_name = "ResNet18-NER-Vision"
        self.model_version = "1.0"

    @property
    def provider_name(self) -> str:
        return self.model_name

    def _load_model(self):
        """Load a trained checkpoint only; never infer with random weights."""
        if self._load_attempted:
            return
        self._load_attempted = True

        model_path = settings.VISION_MODEL_PATH or os.path.join(
            "data", "models", "vision_model.pth"
        )

        if not os.path.exists(model_path):
            logger.warning(
                "Vision checkpoint '%s' is unavailable. Incident classification is disabled.",
                model_path,
            )
            self._model = None
            return

        try:
            import torch
            import torchvision.models as models

            model = models.resnet18(weights=None)
            model.fc = torch.nn.Linear(model.fc.in_features, len(CLASSES))
            checkpoint = torch.load(model_path, map_location="cpu")

            # Accept either a raw state_dict or a common training checkpoint wrapper.
            if isinstance(checkpoint, dict) and "state_dict" in checkpoint:
                checkpoint = checkpoint["state_dict"]
            model.load_state_dict(checkpoint)
            model.eval()
            self._model = model
            logger.info("Loaded trained vision checkpoint from '%s'.", model_path)
        except Exception as exc:
            logger.error("Failed to load trained vision checkpoint: %s", exc)
            self._model = None

    def is_available(self) -> bool:
        return True

    def analyze(self, image_path_or_url: str, image_bytes: Optional[bytes] = None) -> VisionResult:
        self._load_model()

        # No trained model means no incident prediction. Quality analysis may still run,
        # but MODEL_UNAVAILABLE evidence must not be treated as AI classification.
        if self._model is None:
            fallback = RuleBasedVisionProvider()
            res = fallback.analyze(image_path_or_url, image_bytes)
            res.fallback_used = True
            res.model_name = f"{self.provider_name}(model-unavailable)"
            res.processing_mode = "MODEL_UNAVAILABLE"
            res.detected_incidents = []
            res.detected_objects = []
            res.severity_indicators = []
            return res

        start_time = time.time()
        rule_eval = RuleBasedVisionProvider()

        # Fetch image bytes if not supplied
        resolved_path = MediaResolver.resolve_to_path(image_path_or_url) or image_path_or_url
        if not image_bytes and resolved_path and os.path.exists(resolved_path):
            try:
                with open(resolved_path, "rb") as f:
                    image_bytes = f.read()
            except Exception:
                pass

        quality = rule_eval._assess_quality(image_bytes) if image_bytes else ImageQualityMetrics(overall_quality=0.7)

        if quality.is_corrupted:
            return VisionResult(
                image_quality=quality,
                model_name=self.provider_name,
                model_version=self.model_version,
                processing_mode="REAL_MODEL",
                failed=True,
                failure_reason="Image file is corrupted or unreadable",
            )

        try:
            import torch
            from PIL import Image
            import torchvision.transforms as T
            import io as _io

            if image_bytes:
                img = Image.open(_io.BytesIO(image_bytes)).convert("RGB")
            else:
                img = Image.open(resolved_path).convert("RGB")

            transform = T.Compose([
                T.Resize((224, 224)),
                T.ToTensor(),
                T.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])
            ])
            tensor = transform(img).unsqueeze(0)

            with torch.no_grad():
                logits = self._model(tensor)
                probs = torch.softmax(logits, dim=1).squeeze(0)

            detected_incidents = []
            for i, prob in enumerate(probs):
                class_name = CLASSES[i]
                if class_name != "NORMAL_ROAD" and float(prob) >= 0.15:
                    detected_incidents.append(DetectedIncident(type=class_name, confidence=round(float(prob), 2)))

            detected_incidents.sort(key=lambda d: d.confidence, reverse=True)

            latency = round((time.time() - start_time) * 1000, 2)
            top = detected_incidents[0] if detected_incidents else None

            return VisionResult(
                detected_incidents=detected_incidents,
                detected_objects=[d.type for d in detected_incidents],
                severity_indicators=["OBSTRUCTION_VISIBLE"] if top else [],
                image_quality=quality,
                model_name=self.provider_name,
                model_version=self.model_version,
                processing_mode="REAL_MODEL",
                fallback_used=False,
            )
        except Exception as e:
            logger.error(f"RealVisionProvider inference failed for '{image_path_or_url}': {e}")
            fallback = RuleBasedVisionProvider()
            res = fallback.analyze(image_path_or_url, image_bytes)
            res.fallback_used = True
            res.model_name = f"{self.provider_name}(fallback->RuleBased)"
            return res


class SklearnVisionProvider(VisionProvider):
    """
    Real trained ML vision classifier: OpenCV pixel-feature extraction
    (HSV color histogram, edge density, texture) feeding a trained
    RandomForestClassifier, trained offline via
    training/train_vision_classifier.py.

    This avoids requiring a multi-hundred-MB PyTorch + ImageNet-weights
    download (blocked in offline/restricted-network environments), while
    still being a genuine trained model rather than a hand-coded rule: the
    decision boundary over the extracted features is learned from labeled
    images, and confidence comes from the trees' vote distribution.

    Falls back to RuleBasedVisionProvider if the trained model file is
    missing, exactly like RealVisionProvider does for its checkpoint.
    """

    def __init__(self):
        self._bundle = None
        self._load_attempted = False
        self.model_name = "SklearnHSVRandomForest-NER-Vision"
        self.model_version = "1.0"

    @property
    def provider_name(self) -> str:
        return self.model_name

    def _model_path(self) -> str:
        path = settings.VISION_MODEL_PATH or os.path.join("data", "models", "vision_classifier.joblib")
        if not os.path.isabs(path):
            path = os.path.join(settings.BASE_DIR, path)
        return path

    def _load_model(self):
        if self._load_attempted:
            return
        self._load_attempted = True
        path = self._model_path()
        if not os.path.exists(path):
            logger.warning(
                "Trained vision classifier '%s' is unavailable. Incident classification is disabled.", path
            )
            self._bundle = None
            return
        try:
            import joblib
            self._bundle = joblib.load(path)
            logger.info("Loaded trained vision classifier from '%s'.", path)
        except Exception as exc:
            logger.error("Failed to load trained vision classifier: %s", exc)
            self._bundle = None

    def is_available(self) -> bool:
        return True

    def analyze(self, image_path_or_url: str, image_bytes: Optional[bytes] = None) -> VisionResult:
        self._load_model()
        rule_eval = RuleBasedVisionProvider()

        if self._bundle is None:
            res = rule_eval.analyze(image_path_or_url, image_bytes)
            res.fallback_used = True
            res.model_name = f"{self.provider_name}(model-unavailable)"
            res.processing_mode = "MODEL_UNAVAILABLE"
            res.detected_incidents = []
            res.detected_objects = []
            res.severity_indicators = []
            return res

        start_time = time.time()
        resolved_path = MediaResolver.resolve_to_path(image_path_or_url) or image_path_or_url
        if not image_bytes and resolved_path and os.path.exists(resolved_path):
            try:
                with open(resolved_path, "rb") as f:
                    image_bytes = f.read()
            except Exception:
                pass

        quality = rule_eval._assess_quality(image_bytes) if image_bytes else ImageQualityMetrics(overall_quality=0.7)
        if quality.is_corrupted:
            return VisionResult(
                image_quality=quality,
                model_name=self.provider_name,
                model_version=self.model_version,
                processing_mode="SKLEARN_ML",
                failed=True,
                failure_reason="Image file is corrupted or unreadable",
            )

        try:
            import cv2
            import numpy as np
            from training.train_vision_classifier import extract_features

            if image_bytes:
                arr = np.frombuffer(image_bytes, dtype=np.uint8)
                img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
            elif resolved_path and os.path.exists(resolved_path):
                img = cv2.imread(resolved_path)
            else:
                img = None

            if img is None:
                return VisionResult(
                    image_quality=quality,
                    model_name=self.provider_name,
                    model_version=self.model_version,
                    processing_mode="SKLEARN_ML",
                    failed=True,
                    failure_reason="Could not decode image for feature extraction",
                )

            features = extract_features(img).reshape(1, -1)
            model = self._bundle["model"]
            proba = model.predict_proba(features)[0]
            classes = model.classes_
            best_idx = int(proba.argmax())
            predicted_class = classes[best_idx]
            confidence = float(proba[best_idx])
            latency = round((time.time() - start_time) * 1000, 2)

            detected_incidents = []
            severity_indicators = []
            detected_objects = []
            if predicted_class != "NORMAL_ROAD":
                detected_incidents.append(DetectedIncident(type=predicted_class, confidence=round(confidence, 2)))
                detected_objects.append(predicted_class.lower())
                if confidence >= 0.75:
                    severity_indicators.append("high_model_confidence")

            return VisionResult(
                detected_incidents=detected_incidents,
                detected_objects=detected_objects,
                severity_indicators=severity_indicators,
                image_quality=quality,
                model_name=self.provider_name,
                model_version=self.model_version,
                processing_mode="SKLEARN_ML",
                fallback_used=False,
            )
        except Exception as e:
            logger.error(f"Sklearn vision analyze failed: {e}")
            res = rule_eval.analyze(image_path_or_url, image_bytes)
            res.fallback_used = True
            res.model_name = f"{self.provider_name}(fallback->RuleBased)"
            return res


def get_vision_provider() -> VisionProvider:
    """Factory: returns the configured vision provider."""
    provider_name = settings.VISION_PROVIDER.lower()
    if provider_name == "sklearn_ml" and settings.ENABLE_REAL_AI:
        p = SklearnVisionProvider()
        if p.is_available():
            return p
        logger.warning("Sklearn vision requested but not available; using rule_based.")
    if provider_name == "real" and settings.ENABLE_REAL_AI:
        p = RealVisionProvider()
        if p.is_available():
            return p
        logger.warning("Real vision requested but not available; using rule_based.")
    if provider_name in ("real", "rule_based", "sklearn_ml"):
        return RuleBasedVisionProvider()
    return MockVisionProvider()


class VisionIntelligenceEngine:
    """
    Processes photos through the vision provider.
    Handles failures gracefully — one bad photo does not stop others.
    """

    def __init__(self, provider: Optional[VisionProvider] = None):
        self.provider = provider or get_vision_provider()

    def process_photos(
        self,
        photo_urls: List[str],
        photo_bytes_map: Optional[dict] = None,  # url -> bytes for uploaded files
    ) -> List[VisionEvidence]:
        results = []
        for url in photo_urls:
            image_bytes = (photo_bytes_map or {}).get(url)
            ev = self._process_single_photo(url, image_bytes)
            results.append(ev)
        return results

    def _process_single_photo(
        self, url: str, image_bytes: Optional[bytes] = None
    ) -> VisionEvidence:
        try:
            result = self.provider.analyze(url, image_bytes)
        except Exception as e:
            logger.error(f"Vision provider error for '{url}': {e}")
            return VisionEvidence(
                photo_url=url,
                processing_failed=True,
                failure_reason=str(e),
                model_status="VISION_PROVIDER_ERROR",
                model_name=self.provider.provider_name,
                processing_mode="FAILED",
            )

        # Quality-adjusted confidence
        top = result.top_incident
        base_conf = top.confidence if top else 0.0
        quality_factor = result.image_quality.overall_quality
        adjusted_conf = round(base_conf * (0.5 + quality_factor * 0.5), 2)

        if result.failed:
            return VisionEvidence(
                photo_url=url,
                image_quality_score=result.image_quality.overall_quality,
                image_quality_metrics=result.image_quality,
                model_status="VISION_FAILED",
                model_name=result.model_name,
                model_version=result.model_version,
                processing_mode=result.processing_mode,
                fallback_used=result.fallback_used,
                processing_failed=True,
                failure_reason=result.failure_reason,
            )

        return VisionEvidence(
            photo_url=url,
            detected_incidents=result.detected_incidents,
            detected_objects=result.detected_objects,
            probable_incident_type=top.type if top else None,
            confidence=adjusted_conf,
            severity_indicators=result.severity_indicators,
            image_quality_score=result.image_quality.overall_quality,
            image_quality_metrics=result.image_quality,
            model_status=f"VISION_{result.processing_mode}",
            model_name=result.model_name,
            model_version=result.model_version,
            processing_mode=result.processing_mode,
            fallback_used=result.fallback_used,
            processing_failed=False,
        )

    # Legacy compatibility method used in existing tests
    def analyze_image(self, photo_url: str) -> VisionEvidence:
        return self._process_single_photo(photo_url)
