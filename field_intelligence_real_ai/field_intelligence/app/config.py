import os
from pydantic import BaseModel

class Config(BaseModel):
    PROJECT_NAME: str = "Field Report, Disruption & Alert Intelligence System (SIH26002)"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"

    # ── Database ──────────────────────────────────────────────
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./field_intelligence.db")
    TEST_DATABASE_URL: str = os.getenv("TEST_DATABASE_URL", "sqlite:///:memory:")

    BASE_DIR: str = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

    # ── Media Storage ─────────────────────────────────────────
    MEDIA_STORAGE_PATH: str = os.getenv(
        "MEDIA_STORAGE_PATH",
        os.path.join(os.path.dirname(__file__), "..", "data", "media")
    )
    MAX_IMAGE_SIZE_MB: int = int(os.getenv("MAX_IMAGE_SIZE_MB", "10"))
    MAX_VIDEO_SIZE_MB: int = int(os.getenv("MAX_VIDEO_SIZE_MB", "100"))
    MAX_AUDIO_SIZE_MB: int = int(os.getenv("MAX_AUDIO_SIZE_MB", "20"))

    # ── Geographic Boundaries (North Eastern Region) ──────────
    NER_LAT_MIN: float = float(os.getenv("NER_LAT_MIN", "21.5"))
    NER_LAT_MAX: float = float(os.getenv("NER_LAT_MAX", "29.8"))
    NER_LON_MIN: float = float(os.getenv("NER_LON_MIN", "87.5"))
    NER_LON_MAX: float = float(os.getenv("NER_LON_MAX", "97.5"))

    # ── Fusion Weights ────────────────────────────────────────
    TEXT_WEIGHT: float = float(os.getenv("TEXT_WEIGHT", "0.30"))
    VOICE_WEIGHT: float = float(os.getenv("VOICE_WEIGHT", "0.25"))
    PHOTO_WEIGHT: float = float(os.getenv("PHOTO_WEIGHT", "0.25"))
    VIDEO_WEIGHT: float = float(os.getenv("VIDEO_WEIGHT", "0.20"))

    # ── Confidence Thresholds ─────────────────────────────────
    HIGH_CONFIDENCE_THRESHOLD: float = float(os.getenv("HIGH_CONFIDENCE_THRESHOLD", "0.85"))
    DUPLICATE_THRESHOLD: float = float(os.getenv("DUPLICATE_THRESHOLD", "0.65"))
    CRITICAL_ALERT_MIN_CONFIDENCE: float = float(os.getenv("CRITICAL_ALERT_MIN_CONFIDENCE", "0.60"))

    # ── Provider Selection ────────────────────────────────────
    # Defaults now point at the real trained scikit-learn models shipped in
    # data/models/ (see training/train_text_classifier.py and
    # training/train_vision_classifier.py). If those checkpoint files are
    # ever missing, each provider safely falls back to rule_based and says
    # so in its output (model_status / processing_mode) rather than
    # pretending to be AI-driven.
    GEO_PROVIDER: str = os.getenv("GEO_PROVIDER", "mock")
    STT_PROVIDER: str = os.getenv("STT_PROVIDER", "mock")
    VISION_PROVIDER: str = os.getenv("VISION_PROVIDER", "sklearn_ml")
    NLP_PROVIDER: str = os.getenv("NLP_PROVIDER", "sklearn_ml")
    ENABLE_REAL_AI: bool = os.getenv("ENABLE_REAL_AI", "true").lower() == "true"

    # ── AI Model Paths ────────────────────────────────────────
    VISION_MODEL_PATH: str = os.getenv("VISION_MODEL_PATH", "")
    STT_MODEL_PATH: str = os.getenv("STT_MODEL_PATH", "")
    NLP_MODEL_PATH: str = os.getenv("NLP_MODEL_PATH", "")

    # ── Video Processing ──────────────────────────────────────
    MAX_VIDEO_FRAMES: int = int(os.getenv("MAX_VIDEO_FRAMES", "15"))
    VIDEO_SAMPLE_INTERVAL_SEC: float = float(os.getenv("VIDEO_SAMPLE_INTERVAL_SEC", "3.0"))
    FRAME_SIMILARITY_THRESHOLD: float = float(os.getenv("FRAME_SIMILARITY_THRESHOLD", "0.95"))

    # Legacy alias
    @property
    def MEDIA_DIR(self) -> str:
        return self.MEDIA_STORAGE_PATH

settings = Config()
os.makedirs(settings.MEDIA_STORAGE_PATH, exist_ok=True)
