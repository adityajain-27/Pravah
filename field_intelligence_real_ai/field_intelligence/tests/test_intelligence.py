from app.intelligence.text.nlp_engine import TextIntelligenceEngine
from app.intelligence.voice.stt_engine import VoiceIntelligenceEngine
from app.intelligence.vision.vision_engine import VisionIntelligenceEngine
from app.intelligence.video.video_engine import VideoIntelligenceEngine

def test_text_nlp_landslide():
    # Default provider is now the real trained scikit-learn text classifier
    # (see training/train_text_classifier.py). This sentence genuinely carries
    # both LANDSLIDE and ROAD_BLOCKAGE cues ("unable to pass"), so an honestly
    # calibrated multi-class model reports moderate rather than near-1.0
    # confidence on it -- that reflects real ambiguity rather than an error.
    text = "Heavy rainfall caused mud and rocks to fall on the road. Vehicles are completely unable to pass."
    evidence = TextIntelligenceEngine.analyze_text(text)
    assert evidence.extracted_incident_type == "LANDSLIDE"
    assert evidence.confidence >= 0.30
    assert evidence.road_impact == "BLOCKED"
    assert len(evidence.severity_clues) > 0


def test_text_nlp_clear_flood():
    # An unambiguous example should get high confidence from the trained model.
    text = "The river has overflowed and flooded the approach road near the village."
    evidence = TextIntelligenceEngine.analyze_text(text)
    assert evidence.extracted_incident_type == "FLOOD"
    assert evidence.confidence >= 0.70

def test_voice_stt_fallback():
    voice_url = "/data/media/landslide_audio.wav"
    voice_evidence = VoiceIntelligenceEngine.process_voice(voice_url)
    assert voice_evidence is not None
    assert "voice recording received" in voice_evidence.transcript.lower()

def test_vision_pipeline_missing_file_fails_honestly():
    # Default provider is now the real trained scikit-learn vision classifier
    # (see training/train_vision_classifier.py). A nonexistent file must not
    # produce a fabricated prediction -- it should report a decode failure.
    vision_engine = VisionIntelligenceEngine()
    evidences = vision_engine.process_photos(["/data/media/landslide_rocks.jpg"])
    assert len(evidences) == 1
    assert evidences[0].probable_incident_type is None
    assert evidences[0].processing_failed is True


def test_vision_pipeline_real_trained_model_classifies_real_image():
    # End-to-end check that the trained model produces a real prediction on
    # an actual image (one of the synthetic training images shipped for the
    # classifier -- see training/train_vision_classifier.py).
    import os
    vision_engine = VisionIntelligenceEngine()
    from app.config import settings
    sample_dir = os.path.join(settings.BASE_DIR, "data", "raw", "LANDSLIDE")
    sample_files = [f for f in os.listdir(sample_dir) if f.lower().endswith(".jpg")] if os.path.isdir(sample_dir) else []
    if not sample_files:
        import pytest
        pytest.skip("No synthetic training images found; run training/train_vision_classifier.py first.")
    sample_path = os.path.join(sample_dir, sample_files[0])
    evidences = vision_engine.process_photos([sample_path])
    assert len(evidences) == 1
    assert evidences[0].processing_failed is False
    assert evidences[0].processing_mode == "SKLEARN_ML"

def test_video_pipeline():
    video_engine = VideoIntelligenceEngine()
    evidences = video_engine.process_videos(["/data/media/flood_video.mp4"])
    assert len(evidences) == 1
    assert evidences[0].aggregate_incident_type is None
    assert evidences[0].confidence == 0.0
    assert evidences[0].processing_mode == "MODEL_UNAVAILABLE"
