"""
Accessibility Assessment Engine (GAP 4)
=========================================
Determines road accessibility status using multi-source evidence:
- User-selected status
- Text NLP evidence (road_impact keywords)
- Voice transcript evidence
- Photo/video visual evidence
- Severity of incident type
- Contextual clues

States (ordered from best to worst):
  UNKNOWN → FULLY_ACCESSIBLE → DEGRADED → PARTIALLY_BLOCKED → COMPLETELY_BLOCKED
"""
import re
from typing import List, Optional, Tuple
from app.schemas.incident import AccessibilityStatus, AccessibilityAssessment
from app.schemas.evidence import TextEvidence, VisionEvidence, VideoEvidence
from app.schemas.field_report import FieldReport


class AccessibilityAssessmentEngine:
    """
    Multi-evidence accessibility assessment engine.

    Combines user-selected status, text signals, vision signals,
    and incident type context to determine the most likely road
    accessibility state with an associated confidence and reasons list.
    """

    # Text patterns that indicate specific accessibility levels
    COMPLETELY_BLOCKED_PATTERNS = [
        r"no vehicles? can pass",
        r"no.{0,10}pass(ing|able)?",
        r"completely blocked",
        r"zero (access|passage|traffic)",
        r"road (closed|blocked|shut)",
        r"impassable",
        r"unable to pass",
        r"cannot (cross|pass)",
        r"no access",
        r"total blockage",
        r"road collapse",
        r"washed away",
    ]

    PARTIALLY_BLOCKED_PATTERNS = [
        r"one lane (blocked|closed|clear)",
        r"single lane",
        r"partial(ly)? blocked",
        r"partially (open|accessible|passable)",
        r"slow(ly)? moving",
        r"one side clear",
        r"traffic (moving|slow)",
        r"vehicles (moving|passing) slowly",
        r"cautiously passable",
    ]

    DEGRADED_PATTERNS = [
        r"slow(ly)? moving",
        r"vehicles? moving slowly",
        r"congestion",
        r"minor (damage|obstruction)",
        r"reduced speed",
        r"caution",
        r"slippery",
        r"hazardous",
        r"bumper.?to.?bumper",
        r"traffic jam",
    ]

    FULLY_ACCESSIBLE_PATTERNS = [
        r"road clear(ed)?",
        r"traffic (normal|resumed|flowing)",
        r"fully (accessible|open|clear)",
        r"both lanes (open|clear|restored)",
        r"road (open|restored)",
        r"debris cleared",
        r"no obstruction",
    ]

    # Incident types that strongly imply accessibility levels
    INCIDENT_TYPE_DEFAULTS = {
        "LANDSLIDE": AccessibilityStatus.COMPLETELY_BLOCKED,
        "FLOOD": AccessibilityStatus.COMPLETELY_BLOCKED,
        "BRIDGE_DAMAGE": AccessibilityStatus.COMPLETELY_BLOCKED,
        "ROAD_BLOCKAGE": AccessibilityStatus.COMPLETELY_BLOCKED,
        "FALLEN_TREE": AccessibilityStatus.PARTIALLY_BLOCKED,
        "ROAD_DAMAGE": AccessibilityStatus.DEGRADED,
        "VEHICLE_INCIDENT": AccessibilityStatus.PARTIALLY_BLOCKED,
        "TRAFFIC_DISRUPTION": AccessibilityStatus.DEGRADED,
        "INFRASTRUCTURE_DAMAGE": AccessibilityStatus.DEGRADED,
    }

    @classmethod
    def assess(
        cls,
        report: FieldReport,
        fused_incident_type: str,
        text_ev: Optional[TextEvidence] = None,
        photo_evs: Optional[List[VisionEvidence]] = None,
        video_evs: Optional[List[VideoEvidence]] = None,
    ) -> AccessibilityAssessment:
        """
        Assess accessibility from all available evidence sources.
        Returns an AccessibilityAssessment with status, confidence, and reasons.
        """
        photo_evs = photo_evs or []
        video_evs = video_evs or []
        reasons: List[str] = []
        votes: List[Tuple[AccessibilityStatus, float, str]] = []  # (status, weight, source)

        # ── 1. User-selected status (highest authority if explicit) ──
        user_status = (report.accessibility_status or "").strip().upper()
        if user_status and user_status in AccessibilityStatus._value2member_map_:
            status_enum = AccessibilityStatus(user_status)
            votes.append((status_enum, 1.0, "user_selection"))
            reasons.append(f"User/field officer explicitly reported: {user_status}")

        # ── 2. Text evidence ──
        text_to_analyze = None
        if text_ev and text_ev.extracted_incident_type:
            # Use road_impact if available
            ri = (text_ev.road_impact or "").upper()
            if ri == "BLOCKED":
                votes.append((AccessibilityStatus.COMPLETELY_BLOCKED, 0.85, "text_road_impact"))
                reasons.append("Text NLP detected 'BLOCKED' road impact")
            elif ri == "PARTIALLY_BLOCKED":
                votes.append((AccessibilityStatus.PARTIALLY_BLOCKED, 0.80, "text_road_impact"))
                reasons.append("Text NLP detected 'PARTIALLY_BLOCKED' road impact")
            elif ri == "HAZARDOUS":
                votes.append((AccessibilityStatus.DEGRADED, 0.70, "text_road_impact"))
                reasons.append("Text NLP detected 'HAZARDOUS' road condition")

        # ── 3. Free-text pattern analysis (report.text) ──
        if report.text:
            status, conf, matched = cls._analyze_text(report.text.lower())
            if status and matched:
                votes.append((status, conf, "text_pattern"))
                reasons.append(f"Text analysis: '{matched}' → {status.value}")

        # ── 4. Photo evidence ──
        for i, p in enumerate(photo_evs):
            for si in p.severity_indicators:
                si_lower = si.lower()
                if "completely" in si_lower or "both_lanes" in si_lower or "blocked" in si_lower:
                    votes.append((AccessibilityStatus.COMPLETELY_BLOCKED, p.confidence * 0.8, "photo_vision"))
                    reasons.append(f"Photo #{i+1}: '{si}' suggests complete blockage")
                    break
                elif "lane" in si_lower or "partial" in si_lower:
                    votes.append((AccessibilityStatus.PARTIALLY_BLOCKED, p.confidence * 0.75, "photo_vision"))
                    reasons.append(f"Photo #{i+1}: '{si}' suggests partial blockage")
                    break

        # ── 5. Video evidence ──
        for v in video_evs:
            if v.temporal_consistency_score > 0.7 and v.aggregate_incident_type:
                default = cls.INCIDENT_TYPE_DEFAULTS.get(v.aggregate_incident_type, AccessibilityStatus.UNKNOWN)
                if default != AccessibilityStatus.UNKNOWN:
                    votes.append((default, v.confidence * 0.7, "video_temporal"))
                    reasons.append(f"Video temporal analysis: {v.aggregate_incident_type} → {default.value}")

        # ── 6. Incident type default ──
        incident_type_default = cls.INCIDENT_TYPE_DEFAULTS.get(
            fused_incident_type.upper(), None
        )
        if incident_type_default:
            votes.append((incident_type_default, 0.6, "incident_type"))
            reasons.append(f"Incident type '{fused_incident_type}' typically implies {incident_type_default.value}")

        # ── Aggregate votes ──
        if not votes:
            return AccessibilityAssessment(
                accessibility_status=AccessibilityStatus.UNKNOWN,
                confidence=0.3,
                reasons=["No accessibility evidence available; status cannot be determined."]
            )

        # Weighted vote aggregation
        status_weights: dict = {}
        for status, weight, source in votes:
            status_weights[status] = status_weights.get(status, 0.0) + weight

        best_status = max(status_weights, key=lambda s: status_weights[s])
        total_weight = sum(status_weights.values())
        confidence = min(round(status_weights[best_status] / max(total_weight, 0.01), 2), 0.97)

        # If user explicitly selected, boost confidence significantly
        if any(s == "user_selection" for _, _, s in votes):
            confidence = min(confidence + 0.10, 0.97)

        return AccessibilityAssessment(
            accessibility_status=best_status,
            confidence=confidence,
            reasons=reasons
        )

    @classmethod
    def _analyze_text(cls, text_lower: str) -> Tuple[Optional[AccessibilityStatus], float, Optional[str]]:
        """Returns (status, confidence, matched_pattern) from free text."""
        for pattern in cls.COMPLETELY_BLOCKED_PATTERNS:
            m = re.search(pattern, text_lower)
            if m:
                return AccessibilityStatus.COMPLETELY_BLOCKED, 0.88, m.group()

        for pattern in cls.PARTIALLY_BLOCKED_PATTERNS:
            m = re.search(pattern, text_lower)
            if m:
                return AccessibilityStatus.PARTIALLY_BLOCKED, 0.82, m.group()

        for pattern in cls.FULLY_ACCESSIBLE_PATTERNS:
            m = re.search(pattern, text_lower)
            if m:
                return AccessibilityStatus.FULLY_ACCESSIBLE, 0.85, m.group()

        for pattern in cls.DEGRADED_PATTERNS:
            m = re.search(pattern, text_lower)
            if m:
                return AccessibilityStatus.DEGRADED, 0.72, m.group()

        return None, 0.0, None
