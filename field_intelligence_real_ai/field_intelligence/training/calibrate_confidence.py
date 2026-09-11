"""
Confidence Calibration Training Script
========================================
Trains an isotonic regression or Platt scaling calibrator that maps
raw model confidence scores to empirically-validated probabilities.

Usage:
  python training/calibrate_confidence.py

Prerequisites:
  - pip install scikit-learn
  - data/active_learning/samples.jsonl must contain human-labeled samples

Output:
  data/models/confidence_calibrator.pkl
"""

import json
import os
import pickle
import sys
import logging

logging.basicConfig(level=logging.INFO, format="%(message)s")
logger = logging.getLogger(__name__)

# ── Paths ──────────────────────────────────────────────────────────────────────

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAMPLES_PATH = os.path.join(REPO_ROOT, "data", "active_learning", "samples.jsonl")
OUTPUT_PATH = os.path.join(REPO_ROOT, "data", "models", "confidence_calibrator.pkl")


def load_calibration_pairs(samples_path: str):
    """
    Load (raw_confidence, correct) pairs from the active learning JSONL pool.
    A sample is 'correct' (1) if the human_label matches the predicted_label.
    """
    X, y = [], []

    if not os.path.exists(samples_path):
        logger.error(f"Samples file not found: {samples_path}")
        sys.exit(1)

    with open(samples_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue

            # We need both a raw confidence and a human label to calibrate
            if obj.get("type") != "human_label":
                raw_conf = obj.get("max_confidence")
                human_label = obj.get("human_label")
                predicted_label = obj.get("predicted_label")

                if raw_conf is not None and human_label and predicted_label:
                    correct = 1 if human_label == predicted_label else 0
                    X.append([float(raw_conf)])
                    y.append(correct)

    return X, y


def train_calibrator(X, y):
    """Train an isotonic regression calibrator (monotonic, non-parametric)."""
    from sklearn.isotonic import IsotonicRegression
    from sklearn.calibration import CalibratedClassifierCV
    from sklearn.linear_model import LogisticRegression
    import numpy as np

    X_arr = np.array(X)
    y_arr = np.array(y)

    if len(X_arr) < 10:
        logger.warning(
            f"Only {len(X_arr)} calibration samples available. "
            "Need at least 10 for reliable calibration. "
            "Consider collecting more human-verified labels."
        )

    # Use Platt scaling (logistic) for small datasets, isotonic for large
    if len(X_arr) >= 50:
        logger.info("Training isotonic regression calibrator...")
        calibrator = IsotonicRegression(out_of_bounds="clip")
        calibrator.fit(X_arr.ravel(), y_arr)
        # Wrap in a callable that has predict_proba-compatible interface
        # We use a small adapter class for pickling
        calibrator = _IsotonicCalibrator(calibrator)
    else:
        logger.info("Training Platt scaling (logistic) calibrator...")
        lr = LogisticRegression()
        lr.fit(X_arr, y_arr)
        calibrator = lr

    return calibrator


class _IsotonicCalibrator:
    """Adapter wrapping IsotonicRegression with a predict_proba interface."""

    def __init__(self, iso: "IsotonicRegression"):
        self._iso = iso

    def predict_proba(self, X):
        import numpy as np
        probs = self._iso.predict(np.array(X).ravel())
        probs = np.clip(probs, 0.0, 1.0)
        return np.column_stack([1 - probs, probs])


def main():
    logger.info(f"Loading calibration samples from: {SAMPLES_PATH}")
    X, y = load_calibration_pairs(SAMPLES_PATH)
    logger.info(f"Loaded {len(X)} calibration pairs ({sum(y)} correct, {len(y)-sum(y)} incorrect)")

    if len(X) == 0:
        logger.error("No calibration pairs found. Exiting without saving.")
        sys.exit(1)

    calibrator = train_calibrator(X, y)

    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    with open(OUTPUT_PATH, "wb") as f:
        pickle.dump(calibrator, f)

    logger.info(f"Calibrator saved to: {OUTPUT_PATH}")
    logger.info("Set CONFIDENCE_CALIBRATOR_PATH in .env to activate calibrated mode.")


if __name__ == "__main__":
    main()
