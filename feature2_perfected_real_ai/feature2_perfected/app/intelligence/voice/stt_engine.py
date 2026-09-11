"""
Speech-to-Text Provider Architecture (GAP 6)
=============================================
Replaces filename-based transcript inference with a proper provider pattern.

Provider hierarchy:
  SpeechToTextProvider (ABC)
    └── MockSpeechToTextProvider   ← returns neutral transcript (NOT filename-based)
    └── WhisperSpeechToTextProvider ← real Whisper model if available

Pipeline:
  AUDIO FILE
       ↓
  LANGUAGE DETECTION
       ↓
  TRANSCRIPTION
       ↓
  TRANSCRIPTION CONFIDENCE
       ↓
  TEXT NLP PIPELINE

If transcription fails → VOICE_PROCESSING_FAILED status
but other modalities continue normally.
"""
import logging
import os
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Optional, Tuple

from app.config import settings
from app.schemas.evidence import TextEvidence, VoiceEvidence
from app.intelligence.text.nlp_engine import TextIntelligenceEngine

logger = logging.getLogger("field_intelligence.stt")


@dataclass
class STTResult:
    """Result from a speech-to-text transcription."""
    transcript: str
    language: str
    confidence: float
    model_used: str
    processing_mode: str
    fallback_used: bool = False
    failed: bool = False
    failure_reason: Optional[str] = None


class SpeechToTextProvider(ABC):
    """Abstract interface for speech-to-text providers."""

    @abstractmethod
    def transcribe(self, audio_path: str) -> STTResult:
        """
        Transcribe an audio file.
        Must not raise exceptions — return failed=True on error.
        """
        pass

    @property
    @abstractmethod
    def provider_name(self) -> str:
        pass

    def is_available(self) -> bool:
        """Check if this provider is ready to process audio."""
        return True


class MockSpeechToTextProvider(SpeechToTextProvider):
    """
    Mock STT provider for development/testing.
    Returns a neutral transcript indicating voice audio was received.
    Does NOT attempt transcript synthesis from filenames.
    """

    @property
    def provider_name(self) -> str:
        return "MockSpeechToTextProvider"

    def transcribe(self, audio_path: str) -> STTResult:
        """Returns a neutral transcript for test/dev audio."""
        return STTResult(
            transcript="Field report voice recording received. Real STT processing required for full transcription.",
            language="en",
            confidence=0.50,
            model_used=self.provider_name,
            processing_mode="MOCK",
            fallback_used=False,
        )


class WhisperSpeechToTextProvider(SpeechToTextProvider):
    """
    Real STT provider using OpenAI Whisper.
    Falls back to MockSpeechToTextProvider if:
    - whisper library is not installed
    - model file is not available
    - audio file cannot be read
    - any processing error occurs
    """

    def __init__(self, model_size: str = "base"):
        self.model_size = model_size
        self._model = None
        self._load_attempted = False

    @property
    def provider_name(self) -> str:
        return f"WhisperSpeechToTextProvider({self.model_size})"

    def is_available(self) -> bool:
        try:
            import whisper  # noqa: F401
            return True
        except ImportError:
            return False

    def _load_model(self):
        if self._load_attempted:
            return
        self._load_attempted = True
        try:
            import whisper
            model_path = settings.STT_MODEL_PATH
            if model_path and os.path.exists(model_path):
                self._model = whisper.load_model(model_path)
            else:
                self._model = whisper.load_model(self.model_size)
            logger.info(f"Whisper model '{self.model_size}' loaded successfully.")
        except ImportError:
            logger.warning("whisper library not installed; STT will use mock provider.")
        except Exception as e:
            logger.error(f"Failed to load Whisper model: {e}")

    def transcribe(self, audio_path: str) -> STTResult:
        self._load_model()

        if self._model is None:
            # Fallback to mock
            logger.info(f"Whisper model unavailable; falling back to Mock for '{audio_path}'")
            mock = MockSpeechToTextProvider()
            result = mock.transcribe(audio_path)
            result.fallback_used = True
            result.processing_mode = "FALLBACK_TO_MOCK"
            return result

        if not os.path.exists(audio_path):
            return STTResult(
                transcript="",
                language="en",
                confidence=0.0,
                model_used=self.provider_name,
                processing_mode="REAL_WHISPER",
                failed=True,
                failure_reason=f"Audio file not found: {audio_path}"
            )

        try:
            result = self._model.transcribe(audio_path, task="transcribe")
            transcript = result.get("text", "").strip()
            language = result.get("language", "en")

            # Estimate confidence from segments
            segments = result.get("segments", [])
            if segments:
                avg_logprob = sum(s.get("avg_logprob", -1.0) for s in segments) / len(segments)
                confidence = min(max(round(1.0 + avg_logprob / 5.0, 2), 0.0), 1.0)
            else:
                confidence = 0.7 if transcript else 0.0

            return STTResult(
                transcript=transcript,
                language=language,
                confidence=confidence,
                model_used=self.provider_name,
                processing_mode="REAL_WHISPER",
            )
        except Exception as e:
            logger.error(f"Whisper transcription failed for '{audio_path}': {e}")
            return STTResult(
                transcript="",
                language="en",
                confidence=0.0,
                model_used=self.provider_name,
                processing_mode="REAL_WHISPER",
                failed=True,
                failure_reason=str(e)
            )


def get_stt_provider() -> SpeechToTextProvider:
    """Factory: returns the configured STT provider."""
    provider_name = settings.STT_PROVIDER.lower()
    if provider_name == "whisper" and settings.ENABLE_REAL_AI:
        provider = WhisperSpeechToTextProvider()
        if provider.is_available():
            return provider
        logger.warning("Whisper requested but not available; using mock.")
    return MockSpeechToTextProvider()


import time
from app.media.resolver import MediaResolver


class VoiceIntelligenceEngine:
    """
    Voice Intelligence Engine.
    Processes audio through STT then routes transcript to NLP.

    Never crashes the pipeline — returns processing_failed=True on error.
    Supports both instance usage and legacy classmethod usage.
    """

    def __init__(self, stt_provider: Optional[SpeechToTextProvider] = None):
        self.stt_provider = stt_provider or get_stt_provider()

    def process(self, voice_url: Optional[str]) -> Optional[VoiceEvidence]:
        if not voice_url or not voice_url.strip():
            return None

        start_time = time.time()
        logger.info(f"Processing voice: {voice_url}")

        # Resolve media reference to actual local file path via MediaResolver
        resolved_path = MediaResolver.resolve_to_path(voice_url) or voice_url

        stt_result = self.stt_provider.transcribe(resolved_path)
        latency_ms = round((time.time() - start_time) * 1000, 2)

        if stt_result.failed:
            logger.warning(f"Voice processing failed: {stt_result.failure_reason}")
            return VoiceEvidence(
                audio_url=voice_url,
                transcript="",
                language="en",
                transcription_confidence=0.0,
                extracted_text_evidence=None,
                model_status="VOICE_PROCESSING_FAILED",
                processing_mode="FAILED",
                model_used=stt_result.model_used,
                model_version="1.0",
                inference_latency_ms=latency_ms,
                fallback_used=stt_result.fallback_used,
                processing_failed=True,
                failure_reason=stt_result.failure_reason,
            )

        # Route transcript to NLP if we have content
        text_evidence = None
        if stt_result.transcript:
            text_evidence = TextIntelligenceEngine.analyze_text(stt_result.transcript)

        return VoiceEvidence(
            audio_url=voice_url,
            transcript=stt_result.transcript,
            language=stt_result.language,
            transcription_confidence=round(stt_result.confidence, 2),
            extracted_text_evidence=text_evidence,
            model_status=f"STT_{stt_result.processing_mode}",
            processing_mode=stt_result.processing_mode,
            model_used=stt_result.model_used,
            model_version="1.0",
            inference_latency_ms=latency_ms,
            fallback_used=stt_result.fallback_used,
            processing_failed=False,
        )

    @classmethod
    def process_voice(cls, voice_url: Optional[str], stt_provider: Optional[SpeechToTextProvider] = None) -> Optional[VoiceEvidence]:
        engine = cls(stt_provider=stt_provider)
        return engine.process(voice_url)

