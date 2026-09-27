from __future__ import annotations

"""
Complete pipeline — async, writes results to the PostgreSQL DB.

Steps:
  1. Reporter trust lookup (users table → R(u))
  2. Multimodal understanding (text + image + EXIF)
  3. Validation confidence — report quality Q, adjusted by R(u)
  4. Spatial evidence intelligence — nearby reports, agreement score A
  5. Impact zone inference — buffered geometry from all coordinate sources
  6. Confidence assembly — C = 0.30·R + 0.30·Q + 0.25·A + 0.15·P
  7. GIS impact propagation — segment intersection, impact classification
  8. Alpha computation — speed coefficient per segment from D_s × C
  9. DB writes — field_report, segment speeds, segment_state, disruption
 10. Alert insert — Node server's fanOutForAlert + dispatch loop handles push/WS/SMS
"""


import asyncio
import logging
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text

from field_report_processor.app.multimodal import run_multimodal
from field_report_processor.app.spatial_evidence import run_spatial_evidence
from field_report_processor.app.impact_zone import run_impact_zone
from field_report_processor.app.segment_scoring import run_segment_scoring
from field_report_processor.app.db import (
    save_field_report_with_confidence,
    upsert_segment_states,
    upsert_segment_speeds,
    get_reporter_trust,
    geocode_landmark,
    segments_along_highway_corridor,
    SessionLocal,
    check_reporter_jurisdiction,
)
from field_report_processor.app.disruption_merging import find_or_create_disruption
from field_report_processor.app.multimodal import evaluate_quality
from field_report_processor.app.trust.reporter_trust import compute_reporter_trust
from field_report_processor.app.trust.confidence_assembly import assemble_confidence
from field_report_processor.app.speed_alpha.disruption_severity import compute_alpha
from field_report_processor.app.speed_alpha.decay import get_half_life_hours, compute_estimated_clearance

logger = logging.getLogger(__name__)

# Map pipeline severity labels to the Alert.severity enum values in the schema.
_SEVERITY_TO_ALERT: dict[str, str] = {
    "CRITICAL": "critical",
    "HIGH": "critical",
    "MODERATE": "warning",
    "LOW": "info",
    "UNKNOWN": "info",
}


async def _insert_alert(disruption_id: int, severity: str, zone_id: int | None) -> None:
    """
    Insert an Alert row for the new disruption in a dedicated session.

    The Node server's notification.service.fanOutForAlert + dispatch.worker
    picks this up automatically and fans out push / WS / SMS notifications
    to relevant users (trip drivers, zone staff, nearby drivers).
    """
    alert_severity = _SEVERITY_TO_ALERT.get(severity, "info")
    try:
        async with SessionLocal() as session:
            await session.execute(
                text("""
                INSERT INTO alerts (type, severity, disruption_id, zone_id)
                VALUES ('blocked_road'::"AlertType", CAST(:severity AS "AlertSeverity"), :disruption_id, :zone_id)
                ON CONFLICT DO NOTHING
            """),
                {
                    "severity": alert_severity,
                    "disruption_id": disruption_id,
                    "zone_id": zone_id,
                },
            )
            await session.commit()
    except Exception:
        logger.exception("Failed to insert alert for disruption %s", disruption_id)


async def process(db: AsyncSession, report) -> dict:
    """
    Run the full evidence-to-impact pipeline and persist results to the DB.

    Args:
        db:     Async DB session (injected by FastAPI Depends).
        report: Validated FieldReportCreate instance.

    Returns:
        Full intelligence dict consumed by the API response.
    """
    # ── 1. Reporter trust ──────────────────────────────────────────────────────
    reporter_trust = {"reputation": 0.40, "baseline_trust": 0.50, "beta_mean": 0.67, "role": "unknown"}
    reporter_id = report.metadata.get("reporter_id") or getattr(report, "reporter_id", None)
    if reporter_id:
        user_row = await get_reporter_trust(db, reporter_id)
        if user_row:
            reporter_trust = compute_reporter_trust(user_row)

    # ── 1b. Jurisdiction check (officials only) ───────────────────────────
    # If the official is reporting outside their authorized geofence, their
    # effective trust is capped to citizen-level (0.50).
    if reporter_id:
        in_jurisdiction = await check_reporter_jurisdiction(
            db, reporter_id, report.latitude, report.longitude
        )
        if not in_jurisdiction:
            old_rep = reporter_trust["reputation"]
            reporter_trust["reputation"] = min(reporter_trust["reputation"], 0.50)
            logger.info(
                "Reporter %s is outside jurisdiction. Trust capped: %.2f → %.2f",
                reporter_id, old_rep, reporter_trust["reputation"],
            )

    # ── 2. Multimodal understanding ────────────────────────────────────────────
    multi = run_multimodal(report)

    # EXIF coordinates are used only when the report did not already supply
    # coordinates.  A disagreement is kept as evidence rather than silently
    # overwriting either source.
    exif_coordinates = multi["geo_evidence"].get("coordinates")
    if report.latitude is None and exif_coordinates:
        report.latitude, report.longitude = exif_coordinates
        multi["geo_evidence"]["coordinates_used"] = "image_exif"
    elif report.latitude is not None:
        multi["geo_evidence"]["coordinates_used"] = "submitted_report"

    # ── 2b. Database Gazetteer Location Verification ──────────────────────────
    # If the user mentioned named places, look them up against the PostGIS gazetteer
    # materialized view to attach real ground coordinates.
    for loc in multi.get("locations", []):
        if loc.get("latitude") is None:
            pt = await geocode_landmark(db, loc.get("raw_text") or loc.get("normalized_name"))
            if pt:
                loc["latitude"], loc["longitude"] = pt
                loc["coordinates"] = pt
                loc["provider"] = "db_gazetteer_verified"

    # If the report had no GPS coordinates, but a verified place was found in text:
    if report.latitude is None:
        for loc in multi.get("locations", []):
            if loc.get("latitude") is not None:
                report.latitude, report.longitude = loc["latitude"], loc["longitude"]
                multi["geo_evidence"]["coordinates_used"] = "text_gazetteer_resolved"
                break
    multi["validation"] = evaluate_quality(report, multi, r_u=reporter_trust["reputation"])

    # ── 4. Spatial evidence intelligence ──────────────────────────────────────
    space = await run_spatial_evidence(db, report, multi)

    # ── 5. Impact zone inference (2D baseline) ─────────────────────────────────
    zone = run_impact_zone(report, multi, space)

    # ── 6. Type A Linear Corridor Resolution (Highway + Landmarks) ─────────────
    # If the report specifically identifies a road corridor (e.g. NH-13 between
    # Bomdila and Tawang), resolve directly along the highway linestring rather than
    # relying purely on 2D radial buffering across mountain slopes.
    corridor_spec = multi.get("corridor_spec")
    corridor_segments: list[dict] | None = None
    corridor_type = "TYPE_B"

    if corridor_spec and corridor_spec.get("highway_ref"):
        hw = corridor_spec["highway_ref"]
        lm_a_name = corridor_spec.get("landmark_a")
        lm_b_name = corridor_spec.get("landmark_b")
        pt_a = await geocode_landmark(db, lm_a_name) if lm_a_name else None
        pt_b = await geocode_landmark(db, lm_b_name) if lm_b_name else None

        # If image EXIF or submitted GPS is present, use it as pinpoint reference
        pinpoint = None
        if report.latitude is not None and report.longitude is not None:
            pinpoint = (report.latitude, report.longitude)

        corridor_segments = await segments_along_highway_corridor(
            db=db,
            highway_ref=hw,
            pt_a=pt_a,
            pt_b=pt_b,
            pinpoint_pt=pinpoint,
        )
        if corridor_segments:
            corridor_type = "TYPE_A"
            multi["corridor_spec"]["resolved_landmarks"] = {
                "landmark_a": {"name": lm_a_name, "coords": pt_a},
                "landmark_b": {"name": lm_b_name, "coords": pt_b},
            }

    # ── 7. Confidence score assembly ───────────────────────────────────────────
    # p_upvote defaults to 0.5 (neutral prior) until peers vote.
    p_upvote = float(report.metadata.get("upvote_proportion", 0.5))
    confidence_breakdown = assemble_confidence(
        r=reporter_trust["reputation"],
        q=multi["validation"]["score"],
        a=space["agreement_score"],
        p=p_upvote,
    )
    C = confidence_breakdown["confidence_score"]

    # ── 8. GIS impact propagation ──────────────────────────────────────────────
    # Uses corridor segments if Type A resolved them; otherwise 2D impact zone intersection
    segments = await run_segment_scoring(db, zone, multi, space, C, candidate_segments=corridor_segments)

    # ── 8. Alpha (speed coefficient) per segment ───────────────────────────────
    incident = multi["incident"].get("final_incident", "OTHER")
    severity = multi["severity"].get("severity", "UNKNOWN")
    now_ts = report.timestamp or datetime.now(timezone.utc)

    for seg in segments:
        if seg.get("impact_type", "NONE") != "NONE":
            seg["alpha"] = compute_alpha(incident, severity, C)
            seg["estimated_clearance_at"] = compute_estimated_clearance(now_ts, incident, severity)
            seg["decay_half_life_hrs"] = get_half_life_hours(incident, severity)
        else:
            seg["alpha"] = 1.0

    # ── 9. DB writes ───────────────────────────────────────────────────────────
    await save_field_report_with_confidence(db, report, multi, confidence_breakdown)

    speed_pairs = [
        (int(s["segment_id"]), s["alpha"]) for s in segments if s.get("impact_type", "NONE") != "NONE"
    ]
    await upsert_segment_speeds(db, speed_pairs)
    await upsert_segment_states(db, segments)

    segment_ids = [s["segment_id"] for s in segments if s.get("impact_type", "NONE") != "NONE"]
    disruption_id, is_new_disruption = await find_or_create_disruption(
        db=db,
        report=report,
        multi=multi,
        zone=zone,
        segment_ids=segment_ids,
        reporter_trust=reporter_trust,
        confidence_breakdown=confidence_breakdown,
    )

    # ── 10. Alert insert — only for NEW disruptions or severity escalation ──
    if disruption_id and is_new_disruption:
        zone_id = report.metadata.get("zone_id")
        asyncio.create_task(_insert_alert(disruption_id, severity, zone_id))

    # ── Map visualisation (no DB) ──────────────────────────────────────────────
    mapping = _build_map_geojson(report, space, zone, segments)

    return {
        "score": float(multi.get("validation", {}).get("score", 0)),
        "confidence_score": C,
        "confidence_breakdown": confidence_breakdown,
        "report_id": report.report_id,
        "corridor_type": corridor_type,
        "disruption_id": disruption_id,
        "is_new_disruption": is_new_disruption,
        "multimodal_understanding": multi,
        "spatial_evidence_intelligence": space,
        "impact_zone": zone,
        "gis_impact": {
            "segments": segments,
            "scoring_formula": "C = 0.30·R + 0.30·Q + 0.25·A + 0.15·P",
        },
        "map_geojson": mapping,
    }


from shapely.geometry import Point


def _build_map_geojson(report, spatial, zone, segments):
    features = []
    if report.latitude is not None:
        features.append(
            {
                "type": "Feature",
                "properties": {"layer": "raw_field_evidence", "report_id": report.report_id},
                "geometry": Point(report.longitude, report.latitude).__geo_interface__,
            }
        )
    for key, layer in [
        ("supporting_reports", "supporting_evidence"),
        ("conflicting_reports", "conflicting_evidence"),
    ]:
        for r in spatial[key]:
            features.append(
                {
                    "type": "Feature",
                    "properties": {
                        "layer": layer,
                        "report_id": r["report_id"],
                        "agreement": r["agreement"],
                        "conflict": r["conflict"],
                    },
                    "geometry": Point(r["longitude"], r["latitude"]).__geo_interface__,
                }
            )
    if zone["geometry"]:
        features.append(
            {
                "type": "Feature",
                "properties": {"layer": "impact_zone", "confidence": zone["confidence"]},
                "geometry": zone["geometry"],
            }
        )
    for s in segments:
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "layer": "road_segment_impact",
                    **{k: v for k, v in s.items() if k != "geometry"},
                },
                "geometry": s["geometry"],
            }
        )
    return {"type": "FeatureCollection", "features": features}
