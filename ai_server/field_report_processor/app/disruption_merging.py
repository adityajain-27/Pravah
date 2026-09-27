from __future__ import annotations
"""
disruption_merging.py

Orchestrates the find-or-create-disruption flow used by the main pipeline.

Key principle:
  - A physical incident on the ground maps to exactly ONE active disruption row.
  - New field reports are merged into an existing disruption when they are
    spatially co-located and describe the same hazard type.
  - The disruption geometry expands (never contracts) when a new report
    introduces coordinates outside the existing buffer.
  - Evidence Score (ES) is recomputed using the asymptotic formula after
    each new evidence row is added.
  - speed_alpha is updated from D_s and ES using a balanced power formula.
"""

import json
import logging
import math
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text

from field_report_processor.app.db import (
    find_matching_disruption,
    merge_disruption_geometry,
    recompute_disruption_evidence_score,
    update_disruption_speed_alpha,
    append_disruption_evidence,
    update_report_credibility,
    INCIDENT_TO_DB,
    SEVERITY_TO_DB,
    _as_naive_utc,
)
from field_report_processor.app.speed_alpha.disruption_severity import get_disruption_severity, get_alpha_floor
from field_report_processor.app.speed_alpha.decay import get_clearance_hours, get_half_life_hours

logger = logging.getLogger(__name__)

# Corridor hop limit — reports on the same highway more than this distance
# apart are treated as separate incidents, not corridor expansions.
CORRIDOR_MAX_GAP_M: float = 5000.0


def _compute_balanced_alpha(d_s: float, es: float, incident_type: str, severity: str) -> float:
    """
    Compute the balanced speed multiplier alpha.

    Formula: alpha = max(floor, 1.0 - (d_s^0.6 * es^0.5))
    Neither hazard severity (d_s) nor evidence certainty (es) is allowed
    to dominate independently. Physical hazard and evidentiary proof must
    both be strong to significantly degrade routing speeds.
    """
    floor = get_alpha_floor(incident_type, severity)
    raw = 1.0 - (pow(d_s, 0.6) * pow(es, 0.5))
    alpha = max(0.0, min(1.0, raw))
    if floor is not None:
        alpha = max(floor, alpha)
    return round(alpha, 4)


def _compute_report_weight(r: float, q: float, cr: float) -> float:
    """
    Compute the evidentiary weight W of a single report.

    W = clamp((R * Q) * (1.0 + 0.5 * Cr), 0.0, 1.0)

    At creation (Cr=0):    W = R * Q
    If debunked (Cr→-1):   W → 0
    If confirmed (Cr→+1):  W → min(1.0, 1.5 * R * Q)
    """
    w = (r * q) * (1.0 + 0.5 * cr)
    return max(0.0, min(1.0, round(w, 4)))


async def find_or_create_disruption(
    db: AsyncSession,
    report: Any,
    multi: dict,
    zone: dict,
    segment_ids: list[int],
    reporter_trust: dict,
    confidence_breakdown: dict,
) -> tuple[int, bool]:
    """
    Find an existing active disruption matching this report's location and
    hazard type, or create a new one if none exists.

    Returns (disruption_id, is_new_disruption).

    Side effects:
      - Appends a row to disruption_evidence.
      - If merging into existing: expands buffer geometry, credits prior report
        credibility, recomputes ES and speed_alpha.
      - If creating new: inserts disruption row with initial ES and speed_alpha.
    """
    incident_label: str = multi["incident"].get("final_incident", "OTHER")
    severity_label: str = multi["severity"].get("severity", "UNKNOWN")
    db_type = INCIDENT_TO_DB.get(incident_label, "other")
    db_severity = SEVERITY_TO_DB.get(severity_label, "unknown")

    lat = getattr(report, "latitude", None)
    lon = getattr(report, "longitude", None)
    reporter_id = report.metadata.get("reporter_id") or getattr(report, "reporter_id", None)
    corridor_spec = multi.get("corridor_spec")
    zone_geom = zone.get("geometry")

    # Compute initial weight for this report
    r = reporter_trust["reputation"]
    q = confidence_breakdown.get("report_quality", 0.0)
    cr = 0.0  # brand new report, no peer review yet
    weight = _compute_report_weight(r, q, cr)

    d_s = get_disruption_severity(incident_label, severity_label)
    clearance_hrs = get_clearance_hours(incident_label, severity_label)
    half_life_hrs = get_half_life_hours(incident_label, severity_label)

    # ── Search for an existing active disruption ───────────────────────────
    existing = await find_matching_disruption(
        db, lat, lon, incident_label, corridor_spec
    )

    if existing:
        disruption_id = existing["disruption_id"]
        logger.info(
            "Merging report %s into existing disruption %d",
            report.report_id, disruption_id,
        )

        # Expand buffer if this report introduces new coordinates
        if zone_geom:
            await merge_disruption_geometry(db, disruption_id, zone_geom)

        # Expand affected_segment_ids with any new segments from this report
        if segment_ids:
            await _merge_segment_ids(db, disruption_id, segment_ids)

        client_report_id = report.metadata.get("client_report_id", report.report_id)

        # Append evidence for this report
        await append_disruption_evidence(
            db,
            disruption_id=disruption_id,
            weight=weight,
            source_type="field_report",
            source_report_id=str(client_report_id),
            reporter_id=reporter_id,
            supports=True,
            captured_at=report.timestamp,
        )

        # Credit prior reports that pointed to this same disruption
        # (they were talking about the same incident — bump their credibility)
        await _credit_prior_reports(db, disruption_id, r, q)

        # Recompute ES and alpha from full evidence set
        es = await recompute_disruption_evidence_score(db, disruption_id)
        alpha = _compute_balanced_alpha(d_s, es, incident_label, severity_label)
        await update_disruption_speed_alpha(db, disruption_id, d_s, es)

        await db.commit()
        return disruption_id, False

    else:
        # ── Create a new disruption ────────────────────────────────────────
        logger.info(
            "Creating new disruption for report %s: %s/%s",
            report.report_id, incident_label, severity_label,
        )
        # Initial ES from just this single report
        initial_es = weight
        initial_alpha = _compute_balanced_alpha(d_s, initial_es, incident_label, severity_label)

        geom_expr = "ST_GeomFromGeoJSON(:zone_geom_json)" if zone_geom else "NULL::geometry"
        buf_expr = "ST_GeomFromGeoJSON(:buf_geom_json)" if zone_geom else "NULL::geometry"

        confidence_bd = {
            "multimodal_confidence": multi["incident"].get("final_confidence", 0),
            "zone_confidence": zone.get("confidence", 0),
            "severity": severity_label,
            "incident": incident_label,
            "highway_ref": corridor_spec.get("highway_ref") if corridor_spec else None,
        }

        sql = text(f"""
            INSERT INTO disruptions
                (type, severity, status, geom, buffer_polygon,
                 confidence, confidence_breakdown,
                 affected_segment_ids, started_at, expected_clear_at,
                 evidence_score, speed_alpha, decay_time_hrs)
            VALUES
                (:type ::"DisruptionOrReportType",
                 :severity ::"Severity",
                 'active'::"DisruptionStatus",
                 {geom_expr},
                 {buf_expr},
                 :confidence,
                 :confidence_breakdown ::jsonb,
                 :affected_segment_ids,
                 :started_at,
                 :expected_clear_at,
                 :evidence_score,
                 :speed_alpha,
                 :decay_time_hrs)
            RETURNING disruption_id
        """)

        # Ensure segment_ids are ints for PostgreSQL bigint[]
        clean_segment_ids = [int(s) for s in segment_ids if str(s).lstrip("-").isdigit()]

        params: dict = {
            "type": db_type,
            "severity": db_severity,
            "confidence": round(initial_es, 2),
            "confidence_breakdown": json.dumps(confidence_bd),
            "affected_segment_ids": clean_segment_ids,
            "started_at": _as_naive_utc(report.timestamp),
            "expected_clear_at": _as_naive_utc(
                report.timestamp.replace(tzinfo=timezone.utc)
                + __import__('datetime').timedelta(hours=clearance_hrs)
                if report.timestamp else None
            ),
            "evidence_score": round(initial_es, 4),
            "speed_alpha": initial_alpha,
            "decay_time_hrs": clearance_hrs,
        }
        if zone_geom:
            geom_json = json.dumps(zone_geom)
            params["zone_geom_json"] = geom_json
            params["buf_geom_json"] = geom_json

        result = await db.execute(sql, params)
        row = result.fetchone()
        disruption_id: int = row[0] if row else -1

        if disruption_id > 0:
            client_report_id = report.metadata.get("client_report_id", report.report_id)
            await append_disruption_evidence(
                db,
                disruption_id=disruption_id,
                weight=weight,
                source_type="field_report",
                source_report_id=str(client_report_id),
                reporter_id=reporter_id,
                supports=True,
                captured_at=report.timestamp,
            )

        await db.commit()
        return disruption_id, True


async def _merge_segment_ids(
    db: AsyncSession, disruption_id: int, new_segment_ids: list[int]
) -> None:
    """Add new segment IDs to disruption.affected_segment_ids without duplicates."""
    clean_ids = [int(s) for s in new_segment_ids if str(s).lstrip("-").isdigit()]
    if not clean_ids:
        return
    await db.execute(
        text("""
        UPDATE disruptions
           SET affected_segment_ids = ARRAY(
               SELECT DISTINCT unnest(
                   COALESCE(affected_segment_ids, ARRAY[]::bigint[]) ||
                   CAST(:new_ids AS bigint[])
               )
           )
         WHERE disruption_id = :id
        """),
        {"id": disruption_id, "new_ids": clean_ids},
    )


async def _credit_prior_reports(
    db: AsyncSession, disruption_id: int, new_r: float, new_q: float
) -> None:
    """
    When a new report corroborates an existing disruption, boost the credibility
    of prior reports that were also linked to it. The boost is proportional
    to the new report's trust and quality (its citation weight).

    Only credits reports that are still within their voting window
    (i.e. disruption is still active — guaranteed here since we just found it active).
    """
    citation_delta = 1.5 * new_r * new_q

    result = await db.execute(
        text("""
        SELECT source_report_id::text
        FROM disruption_evidence
        WHERE disruption_id = :id
          AND source_type = 'field_report'::"EvidenceSourceType"
          AND source_report_id IS NOT NULL
        """),
        {"id": disruption_id},
    )
    prior_ids = [row[0] for row in result.fetchall()]

    for rid in prior_ids:
        try:
            async with db.begin_nested():
                await update_report_credibility(db, rid, citation_delta)
        except Exception:
            logger.warning("Failed to credit credibility for report %s", rid)
