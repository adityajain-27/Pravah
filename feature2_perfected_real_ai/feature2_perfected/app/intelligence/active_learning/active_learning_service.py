"""
Active Learning Service (Phase 10)
=====================================
Collects high-uncertainty AI predictions and human verification outcomes
as labeled training samples, enabling iterative model improvement.

How it works:
1. During inference, the pipeline calls ActiveLearningService.record_prediction()
   with the model's raw outputs.
2. When human verifiers submit corrections via the verification API,
   the pipeline calls ActiveLearningService.record_human_label().
3. Periodically, training/retrain.py reads the dataset written here
   and retrains the model with the newly labeled examples.

Storage:
  data/active_learning/samples.jsonl — one JSON object per line, appended atomically.

Uncertainty sampling strategy:
  A prediction is added to the active learning pool if its max probability
  is below UNCERTAINTY_THRESHOLD (default 0.70).
"""

import json
import logging
import os
import threading
from datetime import datetime, timezone
from typing import Dict, List, Optional, Any

logger = logging.getLogger("field_intelligence.active_learning")

# ── Configuration ──────────────────────────────────────────────────────────────

DEFAULT_SAMPLES_PATH = os.path.normpath(
    os.path.join(os.path.dirname(__file__), "..", "..", "..", "data", "active_learning", "samples.jsonl")
)
UNCERTAINTY_THRESHOLD = float(os.environ.get("AL_UNCERTAINTY_THRESHOLD", "0.70"))

_write_lock = threading.Lock()


def _ensure_dir(path: str):
    os.makedirs(os.path.dirname(path), exist_ok=True)


def _append_sample(sample: Dict[str, Any], path: str = DEFAULT_SAMPLES_PATH):
    """Thread-safe append of a JSON sample to the JSONL file."""
    _ensure_dir(path)
    with _write_lock:
        with open(path, "a", encoding="utf-8") as f:
            f.write(json.dumps(sample, ensure_ascii=False, default=str) + "\n")


# ═══════════════════════════════════════════════════════════════════════════════

class ActiveLearningService:
    """
    Records AI predictions and human labels for active learning.

    All methods are class methods — no instantiation needed.
    All methods are safe to call even when storage fails.
    """

    @classmethod
    def record_prediction(
        cls,
        report_id: str,
        modality: str,                      # "text" | "vision" | "voice" | "video" | "fusion"
        predicted_label: str,
        raw_scores: Dict[str, float],       # {class_name: probability}
        model_name: str,
        processing_mode: str,
        media_reference: Optional[str] = None,
        text_content: Optional[str] = None,
        samples_path: str = DEFAULT_SAMPLES_PATH,
    ) -> bool:
        """
        Record a model prediction for potential active-learning inclusion.

        Returns True if the sample was accepted into the pool (uncertain prediction),
        False if it was confidently classified (excluded from pool).
        """
        max_score = max(raw_scores.values()) if raw_scores else 0.0

        if max_score >= UNCERTAINTY_THRESHOLD:
            return False  # Model is confident — skip

        sample = {
            "type": "prediction",
            "report_id": report_id,
            "modality": modality,
            "predicted_label": predicted_label,
            "raw_scores": raw_scores,
            "max_confidence": round(max_score, 4),
            "model_name": model_name,
            "processing_mode": processing_mode,
            "media_reference": media_reference,
            "text_content": text_content,
            "human_label": None,
            "label_source": None,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

        try:
            _append_sample(sample, samples_path)
            logger.debug(
                f"[ActiveLearning] Queued uncertain prediction for report '{report_id}' "
                f"({modality}, max_conf={max_score:.2f})"
            )
            return True
        except Exception as e:
            logger.warning(f"ActiveLearningService.record_prediction failed: {e}")
            return False

    @classmethod
    def record_human_label(
        cls,
        report_id: str,
        modality: str,
        human_label: str,
        label_source: str = "human_verifier",   # human_verifier | admin | field_officer
        verifier_id: Optional[str] = None,
        notes: Optional[str] = None,
        samples_path: str = DEFAULT_SAMPLES_PATH,
    ):
        """
        Record a human-verified label for a report.
        This creates a gold-standard labeled example regardless of model confidence.
        """
        sample = {
            "type": "human_label",
            "report_id": report_id,
            "modality": modality,
            "predicted_label": None,
            "raw_scores": {},
            "max_confidence": None,
            "model_name": "human",
            "processing_mode": "HUMAN_VERIFIED",
            "media_reference": None,
            "text_content": None,
            "human_label": human_label,
            "label_source": label_source,
            "verifier_id": verifier_id,
            "notes": notes,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

        try:
            _append_sample(sample, samples_path)
            logger.info(
                f"[ActiveLearning] Human label recorded for report '{report_id}' "
                f"({modality}={human_label}, by {verifier_id or label_source})"
            )
        except Exception as e:
            logger.warning(f"ActiveLearningService.record_human_label failed: {e}")

    @classmethod
    def get_pool_stats(cls, samples_path: str = DEFAULT_SAMPLES_PATH) -> Dict[str, Any]:
        """
        Return statistics about the current active learning pool.
        Safe to call even if the file does not exist yet.
        """
        if not os.path.exists(samples_path):
            return {
                "total_samples": 0,
                "uncertain_predictions": 0,
                "human_labels": 0,
                "modality_breakdown": {},
                "samples_path": samples_path,
            }

        total = uncertain = labeled = 0
        modality_counts: Dict[str, int] = {}

        try:
            with open(samples_path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    obj = json.loads(line)
                    total += 1
                    if obj.get("type") == "human_label":
                        labeled += 1
                    else:
                        uncertain += 1
                    mod = obj.get("modality", "unknown")
                    modality_counts[mod] = modality_counts.get(mod, 0) + 1
        except Exception as e:
            logger.warning(f"Failed to read active learning samples: {e}")

        return {
            "total_samples": total,
            "uncertain_predictions": uncertain,
            "human_labels": labeled,
            "modality_breakdown": modality_counts,
            "uncertainty_threshold": UNCERTAINTY_THRESHOLD,
            "samples_path": samples_path,
        }

    @classmethod
    def load_labeled_samples(cls, samples_path: str = DEFAULT_SAMPLES_PATH) -> List[Dict[str, Any]]:
        """
        Load only human-labeled samples for use in model retraining.
        Returns a list of dicts with 'report_id', 'modality', 'human_label', etc.
        """
        if not os.path.exists(samples_path):
            return []

        labeled = []
        try:
            with open(samples_path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    obj = json.loads(line)
                    if obj.get("type") == "human_label" and obj.get("human_label"):
                        labeled.append(obj)
        except Exception as e:
            logger.warning(f"Failed to load labeled samples: {e}")

        return labeled
