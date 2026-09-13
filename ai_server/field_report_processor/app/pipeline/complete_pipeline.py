"""
Complete pipeline — now async, writes results to the PostgreSQL DB.

Replaces the in-memory MemoryStore with three DB writes:
  1. field_reports row   (save_field_report)
  2. segment_state rows  (upsert_segment_states)
  3. disruptions row     (save_disruption)
"""

from sqlalchemy.ext.asyncio import AsyncSession

from field_report_processor.app.multimodal_understanding.fusion import run as multimodal
from field_report_processor.app.spatial_evidence_intelligence.fusion import run as spatial
from field_report_processor.app.impact_zone_inference.engine import run as impact_zone
from field_report_processor.app.gis_impact_propagation.engine import run as gis
from field_report_processor.app.map_visualization.geojson_builder import build
from field_report_processor.app.db import save_field_report, upsert_segment_states, save_disruption
from field_report_processor.app.multimodal_understanding.validation_confidence import evaluate


async def process(db: AsyncSession, report) -> dict:
    """
    Run the full evidence-to-impact pipeline and persist results to the DB.

    Args:
        db:     async DB session (provided by FastAPI Depends).
        report: validated FieldReportCreate instance.

    Returns:
        The full intelligence dict (same shape as before).
    """
    # ── 1. Multimodal understanding (sync — no DB) ──────────────────────────
    multi = multimodal(report)
    # EXIF is a location source only when the report did not already supply
    # coordinates. A disagreement is retained as evidence rather than being
    # silently overwritten by either source.
    exif_coordinates = multi["geo_evidence"].get("coordinates")
    if report.latitude is None and exif_coordinates:
        report.latitude, report.longitude = exif_coordinates
        multi["geo_evidence"]["coordinates_used"] = "image_exif"
    elif report.latitude is not None:
        multi["geo_evidence"]["coordinates_used"] = "submitted_report"
    multi["validation"] = evaluate(report, multi)

    # ── 2. Spatial evidence intelligence (async — reads nearby reports) ──────
    space = await spatial(db, report, multi)

    # ── 3. Impact zone inference (sync — no DB) ──────────────────────────────
    zone = impact_zone(report, multi, space)

    # ── 4. GIS impact propagation (async — reads road_segments) ─────────────
    segments = await gis(db, zone, multi, space)

    # ── 5. Map visualisation (sync — no DB) ─────────────────────────────────
    mapping = build(report, space, zone, segments)

    # ── 6. Persist to DB ─────────────────────────────────────────────────────
    await save_field_report(db, report, multi)

    await upsert_segment_states(db, segments)

    segment_ids = [s["segment_id"] for s in segments if s.get("impact_type") != "NONE"]
    await save_disruption(db, report, multi, zone, segment_ids)

    # ── 7. Return full intelligence payload ──────────────────────────────────
    return {
        "score": float(multi.get("validation", {}).get("score", 0)),
        "report_id":                    report.report_id,
        "multimodal_understanding":     multi,
        "spatial_evidence_intelligence": space,
        "impact_zone":                  zone,
        "gis_impact": {
            "segments":        segments,
            "scoring_formula": (
                "0.50 spatial + 0.20 severity + 0.15 evidence confidence "
                "+ 0.10 agreement + 0.05 freshness"
            ),
        },
        "map_geojson": mapping,
    }
