from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


class TextEvidence(BaseModel):
    extracted_incident_type: Optional[str] = None
    confidence: float = 0.0
    road_impact: Optional[str] = None  # BLOCKED, PARTIALLY_BLOCKED, CLEAR, UNKNOWN
    severity_clues: List[str] = Field(default_factory=list)
    possible_cause: Optional[str] = None
    vehicle_impact: Optional[str] = None
    accessibility_info: Optional[str] = None
    location_clues: List[str] = Field(default_factory=list)
    model_status: str = "RULE_BASED_NLP"
    processing_mode: str = "RULE_BASED"
    model_name: str = "RuleBasedIncidentNLP"
    model_version: str = "1.0"
    inference_latency_ms: float = 0.0
    fallback_used: bool = False


class VoiceEvidence(BaseModel):
    audio_url: str
    transcript: str
    language: str = "en"
    transcription_confidence: float = 0.0
    extracted_text_evidence: Optional[TextEvidence] = None
    model_status: str = "STT_ADAPTER"
    processing_mode: str = "MOCK"
    model_used: str = "MockSpeechToTextProvider"
    model_version: str = "1.0"
    inference_latency_ms: float = 0.0
    fallback_used: bool = False
    processing_failed: bool = False
    failure_reason: Optional[str] = None


class ImageQualityMetrics(BaseModel):
    blur_score: float = 1.0        # 1.0 = sharp, 0.0 = very blurry
    brightness_score: float = 1.0  # 1.0 = good, 0.0 = too dark/bright
    resolution_adequate: bool = True
    is_corrupted: bool = False
    overall_quality: float = 1.0


class DetectedIncident(BaseModel):
    type: str
    confidence: float


class VisionEvidence(BaseModel):
    photo_url: str
    detected_objects: List[str] = Field(default_factory=list)
    detected_incidents: List[DetectedIncident] = Field(default_factory=list)
    probable_incident_type: Optional[str] = None
    confidence: float = 0.0
    severity_indicators: List[str] = Field(default_factory=list)
    image_quality_score: float = 1.0
    image_quality_metrics: Optional[ImageQualityMetrics] = None
    model_status: str = "VISION_ADAPTER"
    processing_mode: str = "RULE_BASED"
    model_name: str = "RuleBasedVisionProvider"
    model_version: str = "1.0"
    inference_latency_ms: float = 0.0
    fallback_used: bool = False
    processing_failed: bool = False
    failure_reason: Optional[str] = None


class FrameEvidence(BaseModel):
    frame_index: int
    timestamp_sec: float
    detected_objects: List[str] = Field(default_factory=list)
    probable_incident_type: Optional[str] = None
    confidence: float = 0.0
    is_keyframe: bool = True


class VideoEvidence(BaseModel):
    video_url: str
    total_frames_extracted: int = 0
    total_frames_analyzed: int = 0
    key_frame_evidences: List[FrameEvidence] = Field(default_factory=list)
    best_evidence_frame_url: Optional[str] = None
    temporal_consistency_score: float = 0.0
    aggregate_incident_type: Optional[str] = None
    confidence: float = 0.0
    agreement_across_frames: float = 0.0  # fraction of frames agreeing on top type
    model_status: str = "VIDEO_PIPELINE"
    processing_mode: str = "SIMULATED"
    model_name: str = "VideoIntelligenceEngine"
    model_version: str = "1.0"
    inference_latency_ms: float = 0.0
    fallback_used: bool = False
    processing_failed: bool = False
    failure_reason: Optional[str] = None


class LocationEvidence(BaseModel):
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    location_status: str = "UNKNOWN"   # GPS_PROVIDED | GIS_MATCHED | APPROXIMATE | UNKNOWN | GIS_FAILED
    nearest_road: Optional[str] = None
    road_id: Optional[str] = None
    road_segment: Optional[str] = None
    distance_to_road_meters: Optional[float] = None
    district: Optional[str] = None
    state: Optional[str] = None
    corridor_name: Optional[str] = None
    corridor_criticality: str = "UNKNOWN"  # LOW, MODERATE, HIGH, CRITICAL, UNKNOWN
    road_match_status: str = "UNKNOWN"    # MATCHED | APPROXIMATE | UNKNOWN
    provider_used: str = "MockGeoProvider"


class EvidenceBundle(BaseModel):
    report_id: str
    text_evidence: Optional[TextEvidence] = None
    voice_evidence: Optional[VoiceEvidence] = None
    photo_evidences: List[VisionEvidence] = Field(default_factory=list)
    video_evidences: List[VideoEvidence] = Field(default_factory=list)
    location_evidence: Optional[LocationEvidence] = None

    incident_candidates: Dict[str, float] = Field(default_factory=dict)
    fused_primary_incident_type: str = "OTHER"
    fused_confidence: float = 0.0
    fusion_weights_applied: Dict[str, float] = Field(default_factory=dict)
    fusion_explanation: List[str] = Field(default_factory=list)

    # Conflict detection (GAP 13)
    conflict_detected: bool = False
    conflict_score: float = 0.0
    agreement_score: float = 1.0
    conflicting_sources: List[str] = Field(default_factory=list)
    conflict_resolution_explanation: Optional[str] = None

    # Failed modalities (for partial processing)
    failed_modalities: List[str] = Field(default_factory=list)
    processing_notes: List[str] = Field(default_factory=list)

    # Structured fusion provenance (used for evaluation and human review)
    modality_predictions: Dict[str, str] = Field(default_factory=dict)
    modality_agreement_count: int = 0
    disagreeing_modalities: List[str] = Field(default_factory=list)
