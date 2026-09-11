from typing import Optional, List, Dict, Any
from app.schemas.evidence import EvidenceBundle
from app.schemas.field_report import FieldReport
from app.schemas.incident import SeverityAssessment, SeverityLevel, AccessibilityStatus

class SeverityAssessmentEngine:
    """
    Computes explainable multi-factor severity scores:
    Field Officer Input + Text Signals + Vision Signals + Road Accessibility + Road Criticality + Vehicle Impact
    Outputs: LOW, MODERATE, HIGH, CRITICAL with human-readable "Why this severity?" bullet points.
    """

    @classmethod
    def assess_severity(
        cls,
        report: FieldReport,
        bundle: EvidenceBundle,
        accessibility: AccessibilityStatus
    ) -> SeverityAssessment:

        score = 0.0
        explanations: List[str] = []
        factors: Dict[str, Any] = {}

        # Factor 1: Field Officer / User Input (Max 25 pts)
        user_sev = (report.selected_severity or "").upper()
        if user_sev == "CRITICAL":
            score += 25.0
            explanations.append("Field Officer / User flagged incident as CRITICAL severity (+25 pts)")
        elif user_sev == "HIGH":
            score += 20.0
            explanations.append("Field Officer / User flagged incident as HIGH severity (+20 pts)")
        elif user_sev == "MODERATE":
            score += 12.0
            explanations.append("Field Officer / User flagged incident as MODERATE severity (+12 pts)")
        elif user_sev == "LOW":
            score += 5.0

        # Factor 2: Accessibility & Road Status (Max 30 pts)
        if accessibility == AccessibilityStatus.COMPLETELY_BLOCKED:
            score += 30.0
            explanations.append("Road accessibility is COMPLETELY BLOCKED; zero passage possible (+30 pts)")
        elif accessibility == AccessibilityStatus.PARTIALLY_BLOCKED or accessibility == AccessibilityStatus.PASSABLE_SINGLE_LANE:
            score += 20.0
            explanations.append("Road accessibility is PARTIALLY BLOCKED / single-lane pass only (+20 pts)")
        elif accessibility == AccessibilityStatus.HAZARDOUS_PASSABLE:
            score += 15.0
            explanations.append("Road is HAZARDOUS to navigate (+15 pts)")

        # Factor 3: Logistics Corridor Criticality (Max 25 pts)
        if bundle.location_evidence:
            crit = bundle.location_evidence.corridor_criticality.upper()
            factors["corridor_criticality"] = crit
            if crit == "CRITICAL":
                score += 25.0
                explanations.append(f"Incident is located on CRITICAL supply corridor '{bundle.location_evidence.corridor_name}' (+25 pts)")
            elif crit == "HIGH":
                score += 18.0
                explanations.append(f"Incident is located on HIGH importance corridor '{bundle.location_evidence.corridor_name}' (+18 pts)")
            elif crit == "MODERATE":
                score += 10.0

        # Factor 4: Vision & NLP Severity Clues (Max 20 pts)
        vision_indicators_count = sum(len(p.severity_indicators) for p in bundle.photo_evidences)
        if vision_indicators_count > 0:
            score += min(vision_indicators_count * 8.0, 15.0)
            explanations.append(f"Computer vision detected {vision_indicators_count} physical damage/obstruction indicators (+{min(vision_indicators_count * 8.0, 15.0)} pts)")

        if bundle.text_evidence and bundle.text_evidence.severity_clues:
            score += 5.0
            explanations.append(f"Text NLP extracted key severity indicators: {bundle.text_evidence.severity_clues[:2]} (+5 pts)")

        # Final Severity Level Mapping
        if score >= 70.0:
            final_level = SeverityLevel.CRITICAL
        elif score >= 50.0:
            final_level = SeverityLevel.HIGH
        elif score >= 25.0:
            final_level = SeverityLevel.MODERATE
        else:
            final_level = SeverityLevel.LOW

        return SeverityAssessment(
            overall_severity=final_level,
            severity_score=round(score, 1),
            why_this_severity=explanations,
            factors=factors
        )
