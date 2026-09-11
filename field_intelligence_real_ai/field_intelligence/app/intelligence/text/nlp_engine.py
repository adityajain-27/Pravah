"""
Hybrid NLP Intelligence Engine (Phase 7)
==========================================
Supports a three-tier provider hierarchy:

  TextIntelligenceEngine (facade)
    └── TransformersNLPProvider   ← zero-shot / fine-tuned HuggingFace pipeline
    └── SpacyNLPProvider          ← spaCy NER + pattern matching (medium accuracy)
    └── RuleBasedNLPProvider      ← deterministic regex (always available, offline)

Provider is selected at runtime based on:
  - NLP_PROVIDER env var: "transformers" | "spacy" | "rule_based"
  - ENABLE_REAL_AI env var: must be true for non-rule-based providers

The facade TextIntelligenceEngine.analyze_text() always returns a TextEvidence
regardless of which provider is active or whether it fails.
"""

import re
import time
import logging
from abc import ABC, abstractmethod
from typing import Dict, List, Optional, Tuple

from app.config import settings
from app.schemas.evidence import TextEvidence

logger = logging.getLogger("field_intelligence.nlp")


# ── Shared vocabulary ──────────────────────────────────────────────────────────

INCIDENT_PATTERNS: Dict[str, List[str]] = {
    "LANDSLIDE": [
        r"landslide", r"mudslide", r"rockfall", r"mud and rocks", r"debris fall",
        r"hillside collapse", r"earth slip", r"rocks fell", r"slope failure",
        r"debris flow", r"mud flow", r"earth movement",
    ],
    "FLOOD": [
        r"flood", r"waterlogging", r"submerged", r"overflowing river", r"flash flood",
        r"heavy inundation", r"washed away", r"water rising", r"deep water",
        r"overflow", r"water level", r"river burst",
    ],
    "ROAD_BLOCKAGE": [
        r"road blocked", r"completely blocked", r"unable to pass", r"impassable",
        r"cannot cross", r"blocked route", r"no access", r"stuck traffic",
        r"road closed", r"route blocked", r"path blocked",
    ],
    "ROAD_DAMAGE": [
        r"road damage", r"pothole", r"crack", r"cave-in", r"asphalt broken",
        r"erosion", r"washed out road", r"tarmac damaged", r"road surface",
        r"road collapse", r"sinkhole",
    ],
    "BRIDGE_DAMAGE": [
        r"bridge damaged", r"bridge collapsed", r"culvert broken", r"bridge washed away",
        r"weak bridge", r"bridge crack", r"bridge fail", r"bridge structure",
    ],
    "FALLEN_TREE": [
        r"tree fell", r"fallen tree", r"uprooted tree", r"branch blocking",
        r"trees on road", r"tree collapse", r"timber fall",
    ],
    "TRAFFIC_DISRUPTION": [
        r"traffic jam", r"long queue", r"congested", r"gridlock",
        r"slow movement", r"bumper to bumper", r"heavy traffic", r"standstill",
    ],
    "VEHICLE_INCIDENT": [
        r"truck overturned", r"bus breakdown", r"accident", r"vehicle stuck",
        r"collision", r"overturned vehicle", r"truck accident", r"vehicle crash",
    ],
    "INFRASTRUCTURE_DAMAGE": [
        r"electric pole down", r"power cable", r"guardrail broken",
        r"retaining wall collapsed", r"utility pole", r"power line down",
    ],
}

SEVERITY_KEYWORDS = {
    "high": [
        "completely blocked", "unable to pass", "washed away", "collapsed",
        "major", "critical", "severe", "trapped", "dangerous", "emergency",
        "life threatening", "fatal", "destroyed",
    ],
    "moderate": [
        "partially blocked", "single lane", "slow traffic", "hazardous",
        "difficult to pass", "caution", "risky", "challenging",
    ],
}

ROAD_IMPACT_PATTERNS = {
    "BLOCKED": [r"completely blocked", r"unable to pass", r"impassable", r"closed", r"no access"],
    "PARTIALLY_BLOCKED": [r"partially blocked", r"single lane", r"one side clear", r"slow pass", r"slow moving"],
    "HAZARDOUS": [r"slippery", r"risky", r"proceed with caution", r"damaged surface", r"hazardous"],
}

CAUSE_PATTERNS = {
    "Heavy rainfall": [r"rainfall", r"heavy rain", r"rain"],
    "Storm / Cyclone": [r"cyclone", r"storm", r"hurricane", r"typhoon"],
    "Seismic activity": [r"earthquake", r"tremor", r"seismic", r"quake"],
    "Landslide / Debris": [r"landslide", r"debris", r"rockfall"],
    "Flooding": [r"flood", r"water overflow", r"river burst"],
}

VEHICLE_IMPACT_PATTERNS = {
    "Vehicles unable to pass": [r"unable to pass", r"cannot pass", r"no crossing"],
    "Vehicles stranded": [r"stranded", r"stuck", r"trapped"],
    "Slow movement": [r"slow traffic", r"slow movement", r"congested"],
}

# ── Zero-shot classification labels for Transformers provider ──────────────────

TRANSFORMERS_CANDIDATE_LABELS = list(INCIDENT_PATTERNS.keys()) + ["NORMAL", "UNKNOWN"]


# ═══════════════════════════════════════════════════════════════════════════════
#  Provider Base Class
# ═══════════════════════════════════════════════════════════════════════════════

class NLPProvider(ABC):
    """Abstract base for all NLP text classification providers."""

    @abstractmethod
    def classify(self, text: str) -> TextEvidence:
        """Classify text into incident evidence. Must NOT raise exceptions."""
        pass

    @property
    @abstractmethod
    def provider_name(self) -> str:
        pass

    def is_available(self) -> bool:
        return True


# ═══════════════════════════════════════════════════════════════════════════════
#  Rule-Based Provider (always available)
# ═══════════════════════════════════════════════════════════════════════════════

class RuleBasedNLPProvider(NLPProvider):
    """Deterministic regex-based NLP — works offline, no dependencies."""

    @property
    def provider_name(self) -> str:
        return "RuleBasedIncidentNLP"

    def classify(self, text: str) -> TextEvidence:
        start = time.time()
        if not text or not text.strip():
            return TextEvidence(confidence=0.0, model_status="NO_TEXT_PROVIDED",
                                processing_mode="RULE_BASED", model_name=self.provider_name)

        clean = text.lower()
        incident_scores: Dict[str, float] = {}

        for category, patterns in INCIDENT_PATTERNS.items():
            matches = sum(1 for p in patterns if re.search(p, clean))
            if matches > 0:
                incident_scores[category] = min(0.60 + matches * 0.15, 0.95)

        if incident_scores:
            primary_type, confidence = max(incident_scores.items(), key=lambda x: x[1])
        else:
            primary_type, confidence = "OTHER", 0.30

        severity_clues = _extract_severity_clues(clean)
        road_impact = _extract_road_impact(clean)
        possible_cause = _extract_cause(clean)
        vehicle_impact = _extract_vehicle_impact(clean)
        latency = round((time.time() - start) * 1000, 2)

        return TextEvidence(
            extracted_incident_type=primary_type,
            confidence=round(confidence, 2),
            road_impact=road_impact,
            severity_clues=severity_clues,
            possible_cause=possible_cause,
            vehicle_impact=vehicle_impact,
            accessibility_info=road_impact,
            model_status="RULE_BASED_NLP",
            processing_mode="RULE_BASED",
            model_name=self.provider_name,
            model_version="1.0",
            inference_latency_ms=latency,
            fallback_used=False,
        )


# ═══════════════════════════════════════════════════════════════════════════════
#  spaCy Provider
# ═══════════════════════════════════════════════════════════════════════════════

class SpacyNLPProvider(NLPProvider):
    """
    spaCy-based NLP using linguistic patterns and entity recognition.
    Requires: pip install spacy && python -m spacy download en_core_web_sm
    Falls back to RuleBasedNLPProvider if spaCy is unavailable.
    """

    def __init__(self):
        self._nlp = None
        self._load_attempted = False

    @property
    def provider_name(self) -> str:
        return "SpacyNLPProvider"

    def is_available(self) -> bool:
        try:
            import spacy  # noqa: F401
            return True
        except ImportError:
            return False

    def _load(self):
        if self._load_attempted:
            return
        self._load_attempted = True
        try:
            import spacy
            model_name = settings.NLP_MODEL_PATH or "en_core_web_sm"
            self._nlp = spacy.load(model_name)
            logger.info(f"spaCy model '{model_name}' loaded.")
        except Exception as e:
            logger.error(f"spaCy load failed: {e}")

    def classify(self, text: str) -> TextEvidence:
        self._load()
        start = time.time()

        if self._nlp is None:
            logger.info("spaCy unavailable; falling back to rule-based NLP")
            rb = RuleBasedNLPProvider()
            ev = rb.classify(text)
            ev.fallback_used = True
            ev.model_name = f"{self.provider_name}(fallback->RuleBased)"
            return ev

        try:
            doc = self._nlp(text.lower())

            # Use the rule-based scoring as a base and augment with spaCy entities
            clean = text.lower()
            incident_scores: Dict[str, float] = {}
            for category, patterns in INCIDENT_PATTERNS.items():
                matches = sum(1 for p in patterns if re.search(p, clean))
                if matches > 0:
                    incident_scores[category] = min(0.65 + matches * 0.15, 0.95)

            # Boost scores based on detected noun chunks / named entities
            relevant_nouns = {tok.lemma_ for tok in doc if tok.pos_ in ("NOUN", "PROPN")}
            keyword_boosts = {
                "LANDSLIDE": {"landslide", "mudslide", "debris", "rockfall"},
                "FLOOD": {"flood", "inundation", "overflow", "water"},
                "ROAD_BLOCKAGE": {"blockage", "obstruction", "closure"},
                "BRIDGE_DAMAGE": {"bridge", "culvert"},
                "FALLEN_TREE": {"tree", "trunk", "branch"},
            }
            for cat, nouns in keyword_boosts.items():
                if nouns & relevant_nouns:
                    incident_scores[cat] = min(incident_scores.get(cat, 0.50) + 0.10, 0.95)

            if incident_scores:
                primary_type, confidence = max(incident_scores.items(), key=lambda x: x[1])
            else:
                primary_type, confidence = "OTHER", 0.30

            severity_clues = _extract_severity_clues(clean)
            road_impact = _extract_road_impact(clean)
            possible_cause = _extract_cause(clean)
            vehicle_impact = _extract_vehicle_impact(clean)
            latency = round((time.time() - start) * 1000, 2)

            return TextEvidence(
                extracted_incident_type=primary_type,
                confidence=round(confidence, 2),
                road_impact=road_impact,
                severity_clues=severity_clues,
                possible_cause=possible_cause,
                vehicle_impact=vehicle_impact,
                accessibility_info=road_impact,
                model_status="SPACY_NLP",
                processing_mode="SPACY",
                model_name=self.provider_name,
                model_version="1.0",
                inference_latency_ms=latency,
                fallback_used=False,
            )
        except Exception as e:
            logger.error(f"spaCy classify failed: {e}")
            rb = RuleBasedNLPProvider()
            ev = rb.classify(text)
            ev.fallback_used = True
            ev.model_name = f"{self.provider_name}(fallback->RuleBased)"
            return ev


# ═══════════════════════════════════════════════════════════════════════════════
#  Transformers Zero-Shot Provider
# ═══════════════════════════════════════════════════════════════════════════════

class TransformersNLPProvider(NLPProvider):
    """
    HuggingFace zero-shot classification provider.
    Requires: pip install transformers torch

    Default model: facebook/bart-large-mnli (zero-shot, no fine-tuning required)
    Override with NLP_MODEL_PATH env var (e.g., a locally fine-tuned checkpoint).

    Falls back to RuleBasedNLPProvider on error.
    """

    def __init__(self):
        self._pipeline = None
        self._load_attempted = False

    @property
    def provider_name(self) -> str:
        return "TransformersZeroShotNLP"

    def is_available(self) -> bool:
        try:
            import transformers  # noqa: F401
            import torch  # noqa: F401
            return True
        except ImportError:
            return False

    def _load(self):
        if self._load_attempted:
            return
        self._load_attempted = True
        try:
            from transformers import pipeline
            model_id = settings.NLP_MODEL_PATH or "facebook/bart-large-mnli"
            logger.info(f"Loading transformers zero-shot pipeline: {model_id}")
            self._pipeline = pipeline(
                "zero-shot-classification",
                model=model_id,
                device=-1,   # CPU; set to 0 for GPU
            )
            logger.info("Transformers NLP pipeline ready.")
        except Exception as e:
            logger.error(f"Transformers pipeline load failed: {e}")

    def classify(self, text: str) -> TextEvidence:
        self._load()
        start = time.time()

        if self._pipeline is None:
            logger.info("Transformers NLP unavailable; falling back to rule-based")
            rb = RuleBasedNLPProvider()
            ev = rb.classify(text)
            ev.fallback_used = True
            ev.model_name = f"{self.provider_name}(fallback->RuleBased)"
            return ev

        try:
            result = self._pipeline(
                text,
                candidate_labels=TRANSFORMERS_CANDIDATE_LABELS,
                multi_label=False,
            )
            labels: List[str] = result["labels"]
            scores: List[float] = result["scores"]

            # Pick top non-UNKNOWN/NORMAL label
            primary_type = "OTHER"
            confidence = 0.30
            for label, score in zip(labels, scores):
                if label not in ("NORMAL", "UNKNOWN"):
                    primary_type = label
                    confidence = round(score, 2)
                    break

            clean = text.lower()
            severity_clues = _extract_severity_clues(clean)
            road_impact = _extract_road_impact(clean)
            possible_cause = _extract_cause(clean)
            vehicle_impact = _extract_vehicle_impact(clean)
            latency = round((time.time() - start) * 1000, 2)

            return TextEvidence(
                extracted_incident_type=primary_type,
                confidence=confidence,
                road_impact=road_impact,
                severity_clues=severity_clues,
                possible_cause=possible_cause,
                vehicle_impact=vehicle_impact,
                accessibility_info=road_impact,
                model_status="TRANSFORMERS_ZERO_SHOT",
                processing_mode="TRANSFORMERS",
                model_name=self.provider_name,
                model_version="1.0",
                inference_latency_ms=latency,
                fallback_used=False,
            )
        except Exception as e:
            logger.error(f"Transformers classify failed: {e}")
            rb = RuleBasedNLPProvider()
            ev = rb.classify(text)
            ev.fallback_used = True
            ev.model_name = f"{self.provider_name}(fallback->RuleBased)"
            return ev


# ═══════════════════════════════════════════════════════════════════════════════
#  scikit-learn Provider (real trained model, no external model-hub download)
# ═══════════════════════════════════════════════════════════════════════════════

class SklearnNLPProvider(NLPProvider):
    """
    Real trained ML text classifier: TF-IDF vectorizer + Calibrated Linear SVM,
    trained offline via training/train_text_classifier.py (see that file for
    the labeled corpus; reported held-out accuracy is in
    data/models/text_classifier_meta.json).

    Unlike RuleBasedNLPProvider, the incident-type decision is *learned from
    labeled examples*, not hand-written regex. Structured-field extraction
    (severity clues, road impact, cause, vehicle impact) still reuses the
    shared regex helpers below, since those are extraction, not
    classification, and reusing them keeps the output schema consistent
    across providers.

    Falls back to RuleBasedNLPProvider if the trained model file is missing.
    """

    def __init__(self):
        self._model = None
        self._load_attempted = False

    @property
    def provider_name(self) -> str:
        return "SklearnTextClassifier"

    def is_available(self) -> bool:
        try:
            import sklearn  # noqa: F401
            return True
        except ImportError:
            return False

    def _model_path(self) -> str:
        path = settings.NLP_MODEL_PATH or os.path.join("data", "models", "text_classifier.joblib")
        if not os.path.isabs(path):
            path = os.path.join(settings.BASE_DIR, path)
        return path

    def _load(self):
        import os
        if self._load_attempted:
            return
        self._load_attempted = True
        path = self._model_path()
        if not os.path.exists(path):
            logger.warning("Trained text classifier '%s' not found; using rule-based fallback.", path)
            return
        try:
            import joblib
            self._model = joblib.load(path)
            logger.info("Loaded trained text classifier from '%s'.", path)
        except Exception as e:
            logger.error(f"Failed to load trained text classifier: {e}")
            self._model = None

    def classify(self, text: str) -> TextEvidence:
        self._load()
        start = time.time()

        if not text or not text.strip():
            return TextEvidence(confidence=0.0, model_status="NO_TEXT_PROVIDED",
                                processing_mode="SKLEARN_ML", model_name=self.provider_name)

        if self._model is None:
            rb = RuleBasedNLPProvider()
            ev = rb.classify(text)
            ev.fallback_used = True
            ev.model_name = f"{self.provider_name}(fallback->RuleBased, model-unavailable)"
            return ev

        try:
            proba = self._model.predict_proba([text])[0]
            classes = self._model.classes_
            best_idx = int(proba.argmax())
            primary_type = classes[best_idx]
            confidence = float(proba[best_idx])

            if primary_type == "NORMAL":
                # Keep output schema consistent with other providers, which use
                # "OTHER" for non-incident text rather than a dedicated NORMAL label.
                primary_type = "OTHER"

            clean = text.lower()
            severity_clues = _extract_severity_clues(clean)
            road_impact = _extract_road_impact(clean)
            possible_cause = _extract_cause(clean)
            vehicle_impact = _extract_vehicle_impact(clean)
            latency = round((time.time() - start) * 1000, 2)

            return TextEvidence(
                extracted_incident_type=primary_type,
                confidence=round(confidence, 2),
                road_impact=road_impact,
                severity_clues=severity_clues,
                possible_cause=possible_cause,
                vehicle_impact=vehicle_impact,
                accessibility_info=road_impact,
                model_status="SKLEARN_TRAINED_MODEL",
                processing_mode="SKLEARN_ML",
                model_name=self.provider_name,
                model_version="1.0",
                inference_latency_ms=latency,
                fallback_used=False,
            )
        except Exception as e:
            logger.error(f"Sklearn NLP classify failed: {e}")
            rb = RuleBasedNLPProvider()
            ev = rb.classify(text)
            ev.fallback_used = True
            ev.model_name = f"{self.provider_name}(fallback->RuleBased)"
            return ev


# ═══════════════════════════════════════════════════════════════════════════════
#  Provider factory
# ═══════════════════════════════════════════════════════════════════════════════

def get_nlp_provider() -> NLPProvider:
    """Factory: returns the configured NLP provider."""
    provider_cfg = settings.NLP_PROVIDER.lower()
    if settings.ENABLE_REAL_AI:
        if provider_cfg == "sklearn_ml":
            p = SklearnNLPProvider()
            if p.is_available():
                return p
            logger.warning("scikit-learn NLP requested but not available; using rule-based.")
        if provider_cfg == "transformers":
            p = TransformersNLPProvider()
            if p.is_available():
                return p
            logger.warning("Transformers NLP requested but not available; trying spaCy.")
        if provider_cfg in ("spacy", "transformers"):
            p = SpacyNLPProvider()
            if p.is_available():
                return p
            logger.warning("spaCy NLP not available; using rule-based.")
    return RuleBasedNLPProvider()


# ═══════════════════════════════════════════════════════════════════════════════
#  Facade (backward-compatible API)
# ═══════════════════════════════════════════════════════════════════════════════

class TextIntelligenceEngine:
    """
    Public facade used throughout the pipeline.
    Provides both instance and classmethod API for backward compatibility.
    """

    _provider: Optional[NLPProvider] = None  # lazily initialized singleton

    @classmethod
    def _get_provider(cls) -> NLPProvider:
        if cls._provider is None:
            cls._provider = get_nlp_provider()
        return cls._provider

    @classmethod
    def analyze_text(cls, text: Optional[str]) -> TextEvidence:
        """Main entry-point — never raises, always returns TextEvidence."""
        if not text or not text.strip():
            return TextEvidence(confidence=0.0, model_status="NO_TEXT_PROVIDED")
        provider = cls._get_provider()
        try:
            return provider.classify(text)
        except Exception as e:
            logger.error(f"TextIntelligenceEngine.analyze_text error: {e}")
            return RuleBasedNLPProvider().classify(text)


# ═══════════════════════════════════════════════════════════════════════════════
#  Shared extraction helpers
# ═══════════════════════════════════════════════════════════════════════════════

def _extract_severity_clues(clean: str) -> List[str]:
    clues = []
    for kw in SEVERITY_KEYWORDS["high"]:
        if kw in clean:
            clues.append(f"High severity indicator: '{kw}'")
    for kw in SEVERITY_KEYWORDS["moderate"]:
        if kw in clean:
            clues.append(f"Moderate severity indicator: '{kw}'")
    return clues


def _extract_road_impact(clean: str) -> str:
    for impact, patterns in ROAD_IMPACT_PATTERNS.items():
        for p in patterns:
            if re.search(p, clean):
                return impact
    return "UNKNOWN"


def _extract_cause(clean: str) -> Optional[str]:
    for cause, patterns in CAUSE_PATTERNS.items():
        for p in patterns:
            if re.search(p, clean):
                return cause
    return None


def _extract_vehicle_impact(clean: str) -> Optional[str]:
    for impact, patterns in VEHICLE_IMPACT_PATTERNS.items():
        for p in patterns:
            if re.search(p, clean):
                return impact
    return None
