from typing import List
from app.schemas.evidence import EvidenceBundle
from app.schemas.incident import IncidentClassification, IncidentType

class IncidentClassificationEngine:
    """
    Classifies the incident into primary and secondary categories,
    isolating supporting evidence and any conflicting signals.
    """

    @classmethod
    def classify(cls, bundle: EvidenceBundle) -> IncidentClassification:
        primary_str = bundle.fused_primary_incident_type
        
        # Convert string to IncidentType Enum safely
        try:
            primary_enum = IncidentType(primary_str)
        except ValueError:
            primary_enum = IncidentType.OTHER

        secondary_enums: List[IncidentType] = []

        # Find secondary incident candidates with > 0.35 confidence score
        for cand, conf in bundle.incident_candidates.items():
            if cand != primary_str and conf >= 0.35:
                try:
                    secondary_enums.append(IncidentType(cand))
                except ValueError:
                    pass

        supporting: List[str] = []
        conflicting: List[str] = []

        # Evaluate text evidence
        if bundle.text_evidence:
            if bundle.text_evidence.extracted_incident_type == primary_str:
                supporting.append(f"Text description clearly indicates '{primary_str}' (confidence {bundle.text_evidence.confidence})")
            elif bundle.text_evidence.extracted_incident_type:
                conflicting.append(f"Text description suggests '{bundle.text_evidence.extracted_incident_type}'")

        # Evaluate photo evidence
        for idx, p in enumerate(bundle.photo_evidences):
            if p.probable_incident_type == primary_str:
                supporting.append(f"Photo #{idx+1} visual analysis matches '{primary_str}' with objects {p.detected_objects}")
            elif p.probable_incident_type:
                conflicting.append(f"Photo #{idx+1} suggests '{p.probable_incident_type}'")

        # Evaluate voice evidence
        if bundle.voice_evidence and bundle.voice_evidence.extracted_text_evidence:
            v_type = bundle.voice_evidence.extracted_text_evidence.extracted_incident_type
            if v_type == primary_str:
                supporting.append(f"Voice recording transcript matches '{primary_str}'")
            elif v_type:
                conflicting.append(f"Voice recording transcript suggests '{v_type}'")

        if not conflicting:
            supporting.append("No conflicting evidence observed across modalities.")

        return IncidentClassification(
            primary_incident_type=primary_enum,
            secondary_incident_types=secondary_enums,
            confidence=bundle.fused_confidence,
            supporting_evidence=supporting,
            conflicting_evidence=conflicting
        )
