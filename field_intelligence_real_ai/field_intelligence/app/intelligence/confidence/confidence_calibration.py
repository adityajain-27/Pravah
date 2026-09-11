"""
ML Confidence Calibration Engine (Phase 9)
============================================
Learns a calibration mapping from raw model confidence scores to
empirically-validated confidence values, using Platt scaling / isotonic regression.

Two modes:
  - CALIBRATED: uses a fitted sklearn calibrator persisted to disk
  - RAW: passes through the original score unchanged (when no calibrator available)

The calibrator is trained offline by `training/calibrate_confidence.py`
and saved to `data/models/confidence_calibrator.pkl`.

Integration:
  The ConfidenceEngine now calls ConfidenceCalibrationEngine.calibrate()
  before returning the final confidence value.
"""

import logging
import os
import pickle
from typing import Optional

from app.config import settings

logger = logging.getLogger("field_intelligence.confidence_calibration")

# Default path for calibrator model
DEFAULT_CALIBRATOR_PATH = os.path.join(
    os.path.dirname(__file__), "..", "..", "..", "data", "models", "confidence_calibrator.pkl"
)


class ConfidenceCalibrationEngine:
    """
    Singleton calibration engine.
    Loads a persisted isotonic/Platt calibrator (sklearn) from disk.
    Falls back to identity mapping if no calibrator is found.
    """

    _calibrator = None
    _load_attempted: bool = False
    _calibration_mode: str = "RAW"

    @classmethod
    def _load(cls):
        if cls._load_attempted:
            return
        cls._load_attempted = True

        calibrator_path = os.environ.get(
            "CONFIDENCE_CALIBRATOR_PATH", DEFAULT_CALIBRATOR_PATH
        )
        calibrator_path = os.path.normpath(calibrator_path)

        if not os.path.exists(calibrator_path):
            logger.info(
                f"Confidence calibrator not found at '{calibrator_path}'; "
                "using raw (uncalibrated) confidence scores."
            )
            cls._calibration_mode = "RAW"
            return

        try:
            with open(calibrator_path, "rb") as f:
                cls._calibrator = pickle.load(f)
            cls._calibration_mode = "CALIBRATED"
            logger.info(f"Loaded confidence calibrator from '{calibrator_path}'.")
        except Exception as e:
            logger.error(f"Failed to load confidence calibrator: {e}")
            cls._calibration_mode = "RAW"

    @classmethod
    def calibrate(cls, raw_confidence: float) -> float:
        """
        Map a raw model confidence score [0, 1] → calibrated confidence [0, 1].
        Returns the original value unchanged when no calibrator is available.
        """
        cls._load()

        raw_confidence = max(0.0, min(1.0, float(raw_confidence)))

        if cls._calibrator is None:
            return raw_confidence

        try:
            calibrated = float(
                cls._calibrator.predict_proba([[raw_confidence]])[0][1]
            )
            return round(max(0.0, min(1.0, calibrated)), 4)
        except AttributeError:
            # Some sklearn calibrators expose predict() not predict_proba()
            try:
                calibrated = float(cls._calibrator.predict([[raw_confidence]])[0])
                return round(max(0.0, min(1.0, calibrated)), 4)
            except Exception as e2:
                logger.warning(f"Calibrator inference failed: {e2}")
                return raw_confidence
        except Exception as e:
            logger.warning(f"Calibrator failed on score {raw_confidence}: {e}")
            return raw_confidence

    @classmethod
    def calibration_mode(cls) -> str:
        """Returns 'CALIBRATED' or 'RAW'."""
        cls._load()
        return cls._calibration_mode

    @classmethod
    def reset(cls):
        """Reset for testing purposes."""
        cls._calibrator = None
        cls._load_attempted = False
        cls._calibration_mode = "RAW"
