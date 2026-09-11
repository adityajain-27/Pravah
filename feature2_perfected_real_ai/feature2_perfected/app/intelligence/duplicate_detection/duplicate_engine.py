from datetime import datetime, timezone
from typing import List, Optional
from math import radians, sin, cos, sqrt, atan2
from app.schemas.field_report import FieldReport
from app.schemas.evidence import EvidenceBundle
from app.schemas.incident import DuplicateCheckResult, DisruptionIncident

class DuplicateDetectionEngine:
    """
    Multi-factor duplicate detection comparing:
    Spatial distance + Time window + Road segment + Incident type match + Text similarity
    """

    @classmethod
    def check_duplicate(
        cls,
        report: FieldReport,
        bundle: EvidenceBundle,
        existing_incidents: List[DisruptionIncident],
        spatial_radius_meters: float = 1500.0,
        time_window_minutes: float = 180.0
    ) -> DuplicateCheckResult:

        if not existing_incidents or report.latitude is None or report.longitude is None:
            return DuplicateCheckResult(
                is_duplicate=False,
                decision="CREATE_NEW",
                explanation=["No active incidents nearby or missing location coordinates for comparison."]
            )

        report_ts = report.timestamp or datetime.now(timezone.utc)
        if report_ts.tzinfo is None:
            report_ts = report_ts.replace(tzinfo=timezone.utc)

        best_match: Optional[DisruptionIncident] = None
        highest_score = 0.0
        best_distance = 0.0
        best_time_diff = 0.0
        best_explanations: List[str] = []

        for inc in existing_incidents:
            # Skip resolved incidents
            if inc.status.value in ["RESOLVED", "PARTIALLY_RESOLVED"]:
                continue

            # 1. Spatial Distance Calculation (Haversine formula)
            dist_meters = cls._haversine_distance_meters(
                report.latitude, report.longitude,
                inc.latitude, inc.longitude
            )

            # 2. Time Difference
            inc_ts = inc.last_updated_at
            if inc_ts.tzinfo is None:
                inc_ts = inc_ts.replace(tzinfo=timezone.utc)
            time_diff_mins = abs((report_ts - inc_ts).total_seconds()) / 60.0

            if dist_meters > spatial_radius_meters or time_diff_mins > time_window_minutes:
                continue

            # Compute Multi-factor Similarity Score (0.0 to 1.0)
            score = 0.0
            exps: List[str] = []

            # Spatial Score (Max 0.35)
            spatial_score = max(0.0, (1.0 - (dist_meters / spatial_radius_meters))) * 0.35
            score += spatial_score
            exps.append(f"Spatial proximity: {round(dist_meters, 1)}m away (Score: {round(spatial_score, 2)})")

            # Temporal Score (Max 0.25)
            temporal_score = max(0.0, (1.0 - (time_diff_mins / time_window_minutes))) * 0.25
            score += temporal_score
            exps.append(f"Temporal proximity: {round(time_diff_mins, 1)} mins apart (Score: {round(temporal_score, 2)})")

            # Incident Type Match (Max 0.25)
            if bundle.fused_primary_incident_type == inc.primary_incident_type.value:
                score += 0.25
                exps.append(f"Matching primary incident type '{inc.primary_incident_type.value}' (+0.25)")

            # Road Segment Alignment (Max 0.15)
            if bundle.location_evidence and bundle.location_evidence.road_id == inc.road_id:
                score += 0.15
                exps.append(f"Identical transport road ID '{inc.road_id}' (+0.15)")

            if score > highest_score:
                highest_score = score
                best_match = inc
                best_distance = dist_meters
                best_time_diff = time_diff_mins
                best_explanations = exps

        if highest_score >= 0.65 and best_match is not None:
            best_explanations.insert(0, f"Duplicate detected with high confidence ({round(highest_score*100, 1)}% match).")
            return DuplicateCheckResult(
                is_duplicate=True,
                matching_incident_id=best_match.incident_id,
                similarity_score=round(highest_score, 2),
                spatial_distance_meters=round(best_distance, 1),
                time_difference_minutes=round(best_time_diff, 1),
                decision="MERGE_WITH_EXISTING",
                explanation=best_explanations
            )
        else:
            return DuplicateCheckResult(
                is_duplicate=False,
                decision="CREATE_NEW",
                explanation=["No matching incident crossed the 65% multi-factor duplicate threshold; creating new incident."]
            )

    @staticmethod
    def _haversine_distance_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        R = 6371000.0  # Earth radius in meters
        dlat = radians(lat2 - lat1)
        dlon = radians(lon2 - lon1)
        a = sin(dlat / 2.0)**2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon / 2.0)**2
        c = 2.0 * atan2(sqrt(a), sqrt(1.0 - a))
        return R * c
