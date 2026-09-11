from typing import Dict, List, Optional, Tuple

from app.config import settings
from app.schemas.evidence import (
    EvidenceBundle,
    LocationEvidence,
    TextEvidence,
    VideoEvidence,
    VisionEvidence,
    VoiceEvidence,
)


_INVALID_INCIDENT_TYPES = {None, "", "OTHER", "UNKNOWN", "NORMAL", "NORMAL_ROAD"}
_INVALID_MODES = {"MODEL_UNAVAILABLE", "FAILED", "SIMULATED", "MOCK", "FALLBACK_TO_MOCK"}


class MultimodalFusionEngine:
    """Explainable evidence fusion using only valid, attributable predictions.

    A modality receives a fusion weight only when it contributes a usable incident
    prediction. This prevents unavailable models and simulated fallbacks from
    lowering or inflating the final confidence.
    """

    @staticmethod
    def _valid_type(value: Optional[str]) -> bool:
        return value not in _INVALID_INCIDENT_TYPES

    @classmethod
    def fuse_evidence(
        cls,
        report_id: str,
        text_ev: Optional[TextEvidence],
        voice_ev: Optional[VoiceEvidence],
        photo_evs: List[VisionEvidence],
        video_evs: List[VideoEvidence],
        location_ev: Optional[LocationEvidence],
    ) -> EvidenceBundle:
        incident_scores: Dict[str, float] = {}
        weights_applied: Dict[str, float] = {}
        explanations: List[str] = []
        processing_notes: List[str] = []
        modality_predictions: Dict[str, str] = {}
        failed_modalities: List[str] = []
        total_weight_applied = 0.0

        def add(modality: str, incident_type: str, confidence: float, weight: float, explanation: str):
            nonlocal total_weight_applied
            if not cls._valid_type(incident_type) or confidence <= 0:
                return
            incident_scores[incident_type] = incident_scores.get(incident_type, 0.0) + confidence * weight
            weights_applied[modality] = weight
            modality_predictions[modality] = incident_type
            total_weight_applied += weight
            explanations.append(explanation)

        # Text
        if text_ev and cls._valid_type(text_ev.extracted_incident_type) and text_ev.confidence > 0:
            add(
                "text", text_ev.extracted_incident_type, text_ev.confidence, settings.TEXT_WEIGHT,
                f"Text NLP predicted '{text_ev.extracted_incident_type}' with confidence {round(text_ev.confidence, 2)} (weight {settings.TEXT_WEIGHT}).",
            )

        # Voice: mock/fallback transcripts are receipts, not incident evidence.
        if voice_ev:
            if voice_ev.processing_failed:
                failed_modalities.append("voice")
            elif voice_ev.processing_mode in _INVALID_MODES:
                processing_notes.append(f"Voice evidence excluded because processing_mode={voice_ev.processing_mode}.")
            elif voice_ev.extracted_text_evidence:
                v = voice_ev.extracted_text_evidence
                combined = voice_ev.transcription_confidence * v.confidence
                add(
                    "voice", v.extracted_incident_type, combined, settings.VOICE_WEIGHT,
                    f"Voice STT+NLP predicted '{v.extracted_incident_type}' with combined confidence {round(combined, 2)} (weight {settings.VOICE_WEIGHT}).",
                )

        # Photo aggregation: only trained-model predictions count.
        valid_photos = [
            p for p in photo_evs
            if not p.processing_failed
            and p.processing_mode not in _INVALID_MODES
            and cls._valid_type(p.probable_incident_type)
            and p.confidence > 0
        ]
        if any(p.processing_failed for p in photo_evs):
            failed_modalities.append("photo")
        if valid_photos:
            scores: Dict[str, List[float]] = {}
            for p in valid_photos:
                scores.setdefault(p.probable_incident_type, []).append(p.confidence)
            best_type, confs = max(scores.items(), key=lambda item: sum(item[1]) / len(item[1]))
            avg_conf = sum(confs) / len(confs)
            add(
                "photo", best_type, avg_conf, settings.PHOTO_WEIGHT,
                f"Photo vision predicted '{best_type}' across {len(valid_photos)} valid image(s), average confidence {round(avg_conf, 2)} (weight {settings.PHOTO_WEIGHT}).",
            )
        elif photo_evs:
            processing_notes.append("Photo evidence received but no valid trained-model incident prediction was available; photo weight excluded.")

        # Video aggregation: only non-simulated temporal evidence counts.
        valid_videos = [
            v for v in video_evs
            if not v.processing_failed
            and v.processing_mode not in _INVALID_MODES
            and cls._valid_type(v.aggregate_incident_type)
            and v.confidence > 0
            and v.temporal_consistency_score > 0
        ]
        if any(v.processing_failed for v in video_evs):
            failed_modalities.append("video")
        if valid_videos:
            scores: Dict[str, List[float]] = {}
            for v in valid_videos:
                weighted_conf = v.confidence * v.temporal_consistency_score
                scores.setdefault(v.aggregate_incident_type, []).append(weighted_conf)
            best_type, confs = max(scores.items(), key=lambda item: sum(item[1]) / len(item[1]))
            avg_conf = sum(confs) / len(confs)
            add(
                "video", best_type, avg_conf, settings.VIDEO_WEIGHT,
                f"Video temporal aggregation predicted '{best_type}' with weighted confidence {round(avg_conf, 2)} (weight {settings.VIDEO_WEIGHT}).",
            )
        elif video_evs:
            processing_notes.append("Video evidence received but no valid non-simulated incident prediction was available; video weight excluded.")

        if incident_scores and total_weight_applied > 0:
            normalized = {k: v / total_weight_applied for k, v in incident_scores.items()}
            fused_primary_type, fused_raw_conf = max(normalized.items(), key=lambda item: item[1])
            agreeing = [m for m, label in modality_predictions.items() if label == fused_primary_type]
            disagreeing = [m for m, label in modality_predictions.items() if label != fused_primary_type]
            agreement_bonus = 0.05 * max(0, len(agreeing) - 1)
            final_conf = min(round(fused_raw_conf + agreement_bonus, 2), 0.98)
            explanations.append(
                f"Fusion selected '{fused_primary_type}' with {len(agreeing)}/{len(modality_predictions)} agreeing modality predictions and agreement bonus +{round(agreement_bonus, 2)}."
            )
        else:
            fused_primary_type = "OTHER"
            final_conf = 0.30
            agreeing = []
            disagreeing = []
            explanations.append("Insufficient valid incident evidence across active modalities; defaulted to OTHER with low confidence.")

        prediction_count = len(modality_predictions)
        agreement_score = round(len(agreeing) / prediction_count, 2) if prediction_count else 0.0
        conflict_detected = prediction_count >= 2 and len(disagreeing) > 0
        conflict_score = round(1.0 - agreement_score, 2) if prediction_count else 0.0

        if modality_predictions:
            explanations.append(f"Structured modality predictions: {modality_predictions}")

        return EvidenceBundle(
            report_id=report_id,
            text_evidence=text_ev,
            voice_evidence=voice_ev,
            photo_evidences=photo_evs,
            video_evidences=video_evs,
            location_evidence=location_ev,
            incident_candidates={k: round(v / total_weight_applied, 2) for k, v in incident_scores.items()} if total_weight_applied else {},
            fused_primary_incident_type=fused_primary_type,
            fused_confidence=final_conf,
            fusion_weights_applied=weights_applied,
            fusion_explanation=explanations,
            conflict_detected=conflict_detected,
            conflict_score=conflict_score,
            agreement_score=agreement_score,
            conflicting_sources=disagreeing,
            conflict_resolution_explanation=(
                "Primary incident selected by weighted evidence; conflicting modalities are retained for human review."
                if conflict_detected else None
            ),
            failed_modalities=sorted(set(failed_modalities)),
            processing_notes=processing_notes,
            modality_predictions=modality_predictions,
            modality_agreement_count=len(agreeing),
            disagreeing_modalities=disagreeing,
        )
