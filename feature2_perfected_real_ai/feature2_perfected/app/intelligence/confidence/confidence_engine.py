from typing import List, Tuple
from app.schemas.field_report import FieldReport, ValidationResult
from app.schemas.evidence import EvidenceBundle
from app.schemas.incident import ConfidenceBreakdown
from app.intelligence.credibility.reporter_credibility import ReporterCredibilityEngine
from app.intelligence.confidence.confidence_calibration import ConfidenceCalibrationEngine


class ConfidenceEngine:
    """
    Computes overall confidence & data quality scores based on:
    Model confidence + Evidence agreement + Completeness + Media quality + GPS accuracy + Report freshness + Reporter reliability
    """

    @classmethod
    def compute_quality_and_confidence(
        cls,
        report: FieldReport,
        validation: ValidationResult,
        bundle: EvidenceBundle
    ) -> Tuple[float, float, List[str], List[str]]:

        increasing: List[str] = []
        reducing: List[str] = []

        # 1. Base Model Confidence
        base_conf = bundle.fused_confidence
        increasing.append(f"Fused model confidence base: {base_conf}")

        # 2. Data Completeness Impact
        comp_score = validation.completeness.overall_score
        if comp_score >= 0.70:
            increasing.append(f"High report completeness ({round(comp_score*100)}%) across multiple modalities")
        else:
            reducing.append(f"Partial report completeness ({round(comp_score*100)}%); missing some media/metadata")

        # 3. GPS Accuracy & Region Check
        gps_quality = 1.0 if validation.region_status.value == "IN_REGION" else 0.5
        if validation.region_status.value == "IN_REGION":
            increasing.append("GPS coordinates verified inside core NER region")
        elif validation.region_status.value == "NEAR_REGION":
            reducing.append("GPS coordinates slightly outside core boundary")

        if report.gps_accuracy_meters is not None:
            if report.gps_accuracy_meters <= 15.0:
                increasing.append(f"High precision GPS fix ({report.gps_accuracy_meters}m accuracy)")
            elif report.gps_accuracy_meters > 50.0:
                reducing.append(f"Low precision GPS fix ({report.gps_accuracy_meters}m accuracy)")

        # 4. Report Freshness
        if validation.timestamp_status.value == "FRESH":
            increasing.append("Fresh field report submitted within 3 hours")
        elif validation.timestamp_status.value in ["STALE", "HISTORICAL"]:
            reducing.append(f"Older report timestamp ({validation.timestamp_status.value})")

        # 5. Media Quality
        media_quality = 1.0
        if bundle.photo_evidences:
            media_quality = sum(p.image_quality_score for p in bundle.photo_evidences) / len(bundle.photo_evidences)
            if media_quality >= 0.85:
                increasing.append("Clear photo evidence quality")
            else:
                reducing.append("Reduced photo quality score")

        # 6. Reporter Reliability (GAP 11)
        reporter_score = ReporterCredibilityEngine.get_score(report.reporter_id)
        if reporter_score.reliability_score >= 0.75:
            increasing.append(f"High reporter reliability ({reporter_score.status}: {reporter_score.basis})")
        elif reporter_score.reliability_score < 0.50:
            reducing.append(f"Lower reporter reliability ({reporter_score.basis})")

        # Combined Quality Score (0.0 to 1.0)
        quality_score = min(max(comp_score * 0.4 + gps_quality * 0.4 + media_quality * 0.2, 0.1), 1.0)

        # Final Overall Confidence weighted with reporter reliability
        raw_confidence = min(max(base_conf * 0.60 + quality_score * 0.25 + reporter_score.reliability_score * 0.15, 0.10), 0.99)

        # Apply ML calibration (maps raw model confidence → empirical accuracy)
        final_confidence = ConfidenceCalibrationEngine.calibrate(raw_confidence)

        # Level tag
        if final_confidence >= 0.85:
            level = "VERY_HIGH"
        elif final_confidence >= 0.70:
            level = "HIGH"
        elif final_confidence >= 0.50:
            level = "MODERATE"
        else:
            level = "LOW"

        breakdown = ConfidenceBreakdown(
            overall_confidence=round(final_confidence, 2),
            confidence_level=level,
            model_confidence=round(base_conf, 2),
            evidence_agreement=round(bundle.agreement_score, 2),
            data_completeness=round(comp_score, 2),
            data_quality=round(quality_score, 2),
            gps_quality=round(gps_quality, 2),
            media_quality=round(media_quality, 2),
            report_freshness=1.0 if validation.timestamp_status.value == "FRESH" else 0.5,
            reporter_reliability=round(reporter_score.reliability_score, 2),
            positive_factors=increasing,
            negative_factors=reducing,
        )

        return round(final_confidence, 2), round(quality_score, 2), increasing, reducing

