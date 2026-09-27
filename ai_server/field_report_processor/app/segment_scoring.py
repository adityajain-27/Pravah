from __future__ import annotations

"""
Segment scoring — which road segments are affected by a field report?

Given the inferred impact zone and multimodal evidence, this module:
  1. Queries road_segments that spatially intersect or are near the zone.
  2. Scores each segment (impact_score 0–1) using spatial proximity, incident
     severity, evidence quality, peer agreement and evidence freshness.
  3. Classifies each segment into DIRECT / SECONDARY / MONITORING / NONE.
  4. Attaches the report-level confidence C to each affected segment.
     (C replaces the old pre-trust confidence formula.)
"""

from sqlalchemy.ext.asyncio import AsyncSession

from field_report_processor.app.db import segments_intersecting_zone
from field_report_processor.app.config import SEGMENT_SCORE_WEIGHTS

# Severity label → numeric weight
_SEVERITY_WEIGHT = {
    "UNKNOWN": 0.10,
    "LOW": 0.25,
    "MODERATE": 0.50,
    "HIGH": 0.75,
    "CRITICAL": 1.00,
}


def _score(
    row: dict,
    severity: str,
    evidence_confidence: float,
    agreement: float,
    freshness: float,
    conflict: float = 0.0,
) -> float:
    """
    Compute the spatial impact score for one road segment.

    Formula (weights from config.SEGMENT_SCORE_WEIGHTS):
      score = spatial * W_spatial
            + severity_weight * W_severity
            + evidence_confidence * W_evidence
            + agreement * W_agreement
            + freshness * W_freshness
            - conflict * W_conflict_penalty

    `spatial` is the max of:
      - overlap_ratio: fraction of the segment that lies inside the zone
      - proximity: 1 - distance_m / 500 (falls off over 500 m)
    """
    sev_weight = _SEVERITY_WEIGHT.get(severity, 0.10)
    proximity = max(0.0, 1 - row["distance_m"] / 500)
    spatial = max(row["overlap_ratio"], proximity * 0.45)
    w = SEGMENT_SCORE_WEIGHTS

    raw = (
        spatial * w["spatial"]
        + sev_weight * w["severity"]
        + evidence_confidence * w["evidence"]
        + agreement * w["agreement"]
        + freshness * w["freshness"]
        - conflict * w["conflict_penalty"]
    )
    return max(0.0, min(1.0, raw))


def _classify(row: dict, score: float) -> str:
    """
    Classify the impact type for a road segment.

    DIRECT      — segment intersects the zone AND score ≥ 0.55
    SECONDARY   — score ≥ 0.35  (close enough to matter but not inside)
    MONITORING  — score ≥ 0.12  (on the margin, worth watching)
    NONE        — score < 0.12  (negligible influence)
    """
    if row["intersects"] and score >= 0.55:
        return "DIRECT"
    if score >= 0.35:
        return "SECONDARY"
    if score >= 0.12:
        return "MONITORING"
    return "NONE"


async def run_segment_scoring(
    db: AsyncSession,
    zone: dict,
    multi: dict,
    spatial: dict,
    confidence_score: float,
    candidate_segments: list[dict] | None = None,
) -> list[dict]:
    """
    Query affected road segments and compute impact scores.
    Supports either 2D impact zone intersection or direct linear corridor candidate_segments.
    """
    if candidate_segments is not None:
        rows = candidate_segments
    else:
        rows = await segments_intersecting_zone(db, zone["geometry"])
    severity = multi["severity"]["severity"]
    agreement = spatial["agreement_score"]
    freshness = spatial["freshness_score"]
    conflict = spatial["conflict_score"]
    # Use the multimodal incident confidence as the per-segment evidence confidence
    evidence_confidence = multi["incident"]["final_confidence"]

    out = []
    for r in rows:
        s = _score(r, severity, evidence_confidence, agreement, freshness, conflict)
        kind = _classify(r, s)

        reasons: list[str] = []
        if kind != "NONE":
            if r["intersects"]:
                reasons.append("segment intersects inferred impact zone")
            if r["overlap_ratio"] > 0:
                reasons.append("spatial overlap with impact zone")
            if spatial["supporting_reports"]:
                reasons.append("nearby supporting reports")
            if conflict > 0:
                reasons.append("confidence reduced by conflicting nearby evidence")

        out.append(
            {
                "segment_id": r["segment_id"],
                "impact_type": kind,
                "impact_score": round(s, 3),
                # confidence_score = C from the trust system (not the old spatial formula)
                "confidence": round(confidence_score, 3),
                "reasons": reasons if kind != "NONE" else ["nearby low-confidence influence"],
                "road_properties": r["road_properties"],
                "geometry": r["geometry"],
            }
        )
    return out
