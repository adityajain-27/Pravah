from typing import Dict, List, Any, Optional
from app.digital_twin.models.node import LogisticsNode
from app.digital_twin.models.edge import LogisticsEdge
from app.digital_twin.models.impact import UncertaintyAssessment


class ImpactUncertaintyEngine:
    """
    Evaluates analysis uncertainty based on incident verification confidence,
    GPS quality, road match distance, and network completeness.
    """

    def assess_uncertainty(
        self,
        incident_data: Dict[str, Any],
        matched_edge_id: Optional[str],
        nodes_dict: Dict[str, LogisticsNode],
        edges_dict: Dict[str, LogisticsEdge]
    ) -> UncertaintyAssessment:
        inc_conf = float(incident_data.get("confidence", 0.85))
        lat = incident_data.get("latitude")
        lon = incident_data.get("longitude")

        gps_quality = 1.0 if (lat is not None and lon is not None) else 0.5
        road_match_conf = 1.0 if matched_edge_id else 0.4
        net_completeness = 0.90  # Synthetic demonstration network

        composite_score = round(
            0.35 * inc_conf +
            0.25 * gps_quality +
            0.25 * road_match_conf +
            0.15 * net_completeness,
            3
        )

        reasons = []
        if composite_score >= 0.80:
            level = "HIGH_CONFIDENCE"
            reasons.append("High verification confidence and precise spatial road matching.")
        elif composite_score >= 0.55:
            level = "MEDIUM_CONFIDENCE"
            reasons.append("Moderate confidence due to approximate GPS coordinates or partial supply data.")
        else:
            level = "LOW_CONFIDENCE"
            reasons.append("Low confidence: unverified field report or unmatched spatial location.")

        if not matched_edge_id:
            reasons.append("Spatial road matching returned UNMATCHED; network impact is estimated.")

        return UncertaintyAssessment(
            overall_confidence_level=level,
            confidence_score=composite_score,
            incident_confidence=inc_conf,
            gps_accuracy_score=gps_quality,
            road_match_confidence=road_match_conf,
            network_completeness=net_completeness,
            reasons=reasons
        )
