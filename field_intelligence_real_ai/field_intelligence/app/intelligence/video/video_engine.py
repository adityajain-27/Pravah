"""
Video Intelligence Engine (GAP 8)
====================================
Real video frame extraction using OpenCV (cv2) with graceful fallback.

Pipeline:
  VIDEO
      ↓
  VALIDATE
      ↓
  READ METADATA (duration, fps, resolution)
      ↓
  EXTRACT FRAMES (configurable interval)
      ↓
  SELECT KEY FRAMES
      ↓
  REMOVE NEAR-DUPLICATES (pixel hash comparison)
      ↓
  RUN VISION MODEL on each key frame
      ↓
  TEMPORAL AGGREGATION
      ↓
  VIDEO EVIDENCE

Falls back to simulated frame extraction if OpenCV is not installed.
"""
import hashlib
import logging
import os
import tempfile
from typing import List, Optional, Dict

from app.config import settings
from app.schemas.evidence import VideoEvidence, FrameEvidence, VisionEvidence
from app.intelligence.vision.vision_engine import VisionIntelligenceEngine

logger = logging.getLogger("field_intelligence.video")


def _try_import_cv2():
    try:
        import cv2
        return cv2
    except ImportError:
        return None


import time
from app.media.resolver import MediaResolver


class VideoIntelligenceEngine:
    """
    Processes video by extracting real frames with OpenCV (if available).
    Falls back to simulated extraction when OpenCV is absent.

    Configuration (from settings):
      MAX_VIDEO_FRAMES — maximum key frames to analyze (default 15)
      VIDEO_SAMPLE_INTERVAL_SEC — seconds between frame samples (default 3.0)
      FRAME_SIMILARITY_THRESHOLD — fraction similarity for near-duplicate filter (default 0.95)
    """

    def __init__(self, vision_engine: Optional[VisionIntelligenceEngine] = None):
        self.vision_engine = vision_engine or VisionIntelligenceEngine()
        self.max_frames = settings.MAX_VIDEO_FRAMES
        self.sample_interval = settings.VIDEO_SAMPLE_INTERVAL_SEC
        self.similarity_threshold = settings.FRAME_SIMILARITY_THRESHOLD
        self.model_name = "OpenCV-VideoIntelligenceEngine"
        self.model_version = "1.0"

    def process_videos(self, video_urls: List[str]) -> List[VideoEvidence]:
        results = []
        for url in video_urls:
            try:
                results.append(self._process_single_video(url))
            except Exception as e:
                logger.error(f"Video processing error for '{url}': {e}")
                results.append(VideoEvidence(
                    video_url=url,
                    processing_failed=True,
                    failure_reason=str(e),
                    model_status="VIDEO_PROCESSING_ERROR",
                    processing_mode="FAILED",
                ))
        return results

    def _process_single_video(self, video_url: str) -> VideoEvidence:
        cv2 = _try_import_cv2()
        start_time = time.time()

        resolved_path = MediaResolver.resolve_to_path(video_url) or video_url
        file_exists = os.path.exists(resolved_path)

        if cv2 and file_exists:
            res = self._process_with_opencv(cv2, resolved_path)
            res.video_url = video_url
        else:
            # A missing video or unavailable decoder must never fabricate temporal evidence.
            # We return an explicit unavailable result rather than simulated incident frames.
            reason = (
                f"Video file '{video_url}' not found on disk"
                if not file_exists else
                "OpenCV (cv2) is not installed"
            )
            logger.info("%s; returning MODEL_UNAVAILABLE without synthetic evidence.", reason)
            res = VideoEvidence(
                video_url=video_url,
                total_frames_extracted=0,
                total_frames_analyzed=0,
                aggregate_incident_type=None,
                confidence=0.0,
                temporal_consistency_score=0.0,
                agreement_across_frames=0.0,
                model_status="VIDEO_MODEL_UNAVAILABLE",
                processing_mode="MODEL_UNAVAILABLE",
                fallback_used=True,
                processing_failed=False,
                failure_reason=reason,
            )

        res.inference_latency_ms = round((time.time() - start_time) * 1000, 2)
        res.model_name = self.model_name
        res.model_version = self.model_version
        return res

    # ── Real OpenCV processing ─────────────────────────────────────────────────
    def _process_with_opencv(self, cv2, video_url: str) -> VideoEvidence:
        cap = cv2.VideoCapture(video_url)
        if not cap.isOpened():
            logger.warning(f"Could not open video '{video_url}'; returning MODEL_UNAVAILABLE.")
            return VideoEvidence(
                video_url=video_url,
                model_status="VIDEO_UNREADABLE",
                processing_mode="MODEL_UNAVAILABLE",
                fallback_used=True,
                processing_failed=True,
                failure_reason="Video could not be opened by OpenCV",
            )

        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        total_frames_in_video = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        duration_sec = total_frames_in_video / fps

        # Build sample timestamps
        sample_timestamps = []
        t = 0.0
        while t < duration_sec and len(sample_timestamps) < self.max_frames:
            sample_timestamps.append(t)
            t += self.sample_interval

        frame_evidences: List[FrameEvidence] = []
        incident_type_counts: Dict[str, int] = {}
        seen_hashes = set()
        total_extracted = 0

        for idx, ts in enumerate(sample_timestamps):
            frame_no = int(ts * fps)
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_no)
            ret, frame = cap.read()
            if not ret:
                continue
            total_extracted += 1

            # Near-duplicate filter via frame hash
            frame_hash = hashlib.md5(frame.tobytes()).hexdigest()[:16]
            if frame_hash in seen_hashes:
                continue
            seen_hashes.add(frame_hash)

            # Encode frame as JPEG bytes for vision
            success, buf = cv2.imencode(".jpg", frame)
            if not success:
                continue
            frame_bytes = buf.tobytes()

            # Run vision on frame bytes (as a temp URL reference)
            frame_url = f"{video_url}#frame_{idx}_{int(ts)}s"
            vision_res = self.vision_engine._process_single_photo(frame_url, frame_bytes)

            fe = FrameEvidence(
                frame_index=idx,
                timestamp_sec=ts,
                detected_objects=vision_res.detected_objects,
                probable_incident_type=vision_res.probable_incident_type,
                confidence=vision_res.confidence,
                is_keyframe=True,
            )
            frame_evidences.append(fe)

            ptype = vision_res.probable_incident_type or "OTHER"
            incident_type_counts[ptype] = incident_type_counts.get(ptype, 0) + 1

        cap.release()
        return self._aggregate(video_url, frame_evidences, incident_type_counts, total_extracted, "REAL_OPENCV")

    # ── Simulated fallback ─────────────────────────────────────────────────────
    def _process_simulated(self, video_url: str) -> VideoEvidence:
        """Legacy compatibility helper: never synthesize incident predictions."""
        return VideoEvidence(
            video_url=video_url,
            total_frames_extracted=0,
            total_frames_analyzed=0,
            aggregate_incident_type=None,
            confidence=0.0,
            temporal_consistency_score=0.0,
            agreement_across_frames=0.0,
            model_status="VIDEO_MODEL_UNAVAILABLE",
            processing_mode="MODEL_UNAVAILABLE",
            fallback_used=True,
            processing_failed=False,
            failure_reason="Synthetic video inference is disabled for integrity.",
        )

    # ── Temporal aggregation ───────────────────────────────────────────────────
    def _aggregate(
        self,
        video_url: str,
        frame_evidences: List[FrameEvidence],
        incident_type_counts: Dict[str, int],
        total_extracted: int,
        processing_mode: str,
    ) -> VideoEvidence:
        if incident_type_counts:
            agg_type, match_count = max(incident_type_counts.items(), key=lambda x: x[1])
            n_frames = max(len(frame_evidences), 1)
            consistency_score = round(match_count / n_frames, 2)
            agreement = round(match_count / n_frames, 2)

            # Confidence: base from consistency + boost for high agreement
            agg_conf = min(0.60 + consistency_score * 0.35, 0.95)

            best_frame = (
                f"{video_url}#frame_best"
                if frame_evidences else None
            )
        else:
            agg_type = None
            consistency_score = 0.0
            agreement = 0.0
            agg_conf = 0.30
            best_frame = None

        return VideoEvidence(
            video_url=video_url,
            total_frames_extracted=total_extracted,
            total_frames_analyzed=len(frame_evidences),
            key_frame_evidences=frame_evidences,
            best_evidence_frame_url=best_frame,
            temporal_consistency_score=consistency_score,
            aggregate_incident_type=agg_type,
            confidence=round(agg_conf, 2),
            agreement_across_frames=agreement,
            model_status=f"VIDEO_{processing_mode}",
            processing_mode=processing_mode,
            fallback_used=(processing_mode == "SIMULATED"),
            processing_failed=False,
        )
