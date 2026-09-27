from __future__ import annotations
"""
Impact zone geometry inference.

Given a report and all its evidence (multimodal + spatial), computes the
geographic polygon that represents the area likely affected by the incident.

The zone is built by:
  1. Collecting every coordinate we trust: GPS from the report, EXIF from the
     image, NLP-extracted highway / place name coordinates, and coordinates of
     supporting nearby reports.
  2. Computing an adaptive buffer radius that accounts for GPS uncertainty,
     DBSCAN cluster spread, and corroboration from peers.
  3. Merging the per-coordinate buffers into one union polygon.
  4. Computing a zone confidence score (distinct from the radius) that measures
     how much we trust the *location* of the zone, not its size.
"""

from shapely.geometry import Point, mapping
from shapely.ops import unary_union, transform
from pyproj import Transformer

from field_report_processor.app.config import (
    BASE_RADIUS_M,
    DEFAULT_COLD_START_RADIUS_M,
    DEFAULT_FLOOD_COLD_START_RADIUS_M,
    TRUSTED_OFFICER_GEO_RELIABILITY,
    DEFAULT_GEO_RELIABILITY,
    METRIC_CRS,
)

# Coordinate system transformers — module-level to avoid re-construction per call.
_TO_METRIC = Transformer.from_crs("EPSG:4326", METRIC_CRS, always_xy=True).transform
_TO_WGS84  = Transformer.from_crs(METRIC_CRS, "EPSG:4326", always_xy=True).transform


# ── Geometry helpers ─────────────────────────────────────────────────────────

def _point(lat: float, lon: float) -> Point:
    return Point(lon, lat)


def _buffer_m(p: Point, metres: float):
    """Project → buffer in metres → reproject back to WGS-84."""
    return transform(_TO_WGS84, transform(_TO_METRIC, p).buffer(metres))


def _merge_zones(geometries: list) -> object:
    return unary_union(geometries).buffer(0)


# ── Radius computation ───────────────────────────────────────────────────────

def _base_radius(incident: str) -> float:
    """
    Incident-type baseline radius in metres.

    Falls back to 150 m for unknown types.  Configured in config.BASE_RADIUS_M.
    """
    return BASE_RADIUS_M.get(incident, 150)


def _adaptive_radius(
    base: float,
    gps_accuracy: float | None,
    evidence_confidence: float,
    agreement: float,
    spread: float,
    num_supports: int,
) -> tuple[float, dict]:
    """
    Grow or shrink the base radius based on positional uncertainty and peer evidence.

    - GPS accuracy adds uncertainty (more uncertain → bigger zone to be safe).
    - Cluster spread from DBSCAN reflects how spread out peer reports are.
    - Corroboration from agreement + num_supports *shrinks* the zone (we're
      more certain about the location when multiple people report independently).
    """
    uncertainty   = (gps_accuracy or 30) * 0.8
    corroboration = min(80, num_supports * 25 + agreement * 55)
    spatial_add   = min(500, spread * 0.35)
    radius = max(50, base + uncertainty + spatial_add - corroboration)
    detail = {
        "base_radius_m":              base,
        "gps_uncertainty_adjustment_m": uncertainty,
        "cluster_spread_adjustment_m":  spatial_add,
        "corroboration_reduction_m":    corroboration,
    }
    return radius, detail


def _adjust_for_confidence(
    radius: float, confidence: float, agreement: float, conflict: float
) -> tuple[float, float]:
    """
    Expand the zone when confidence is low or conflict is high; shrink when
    confidence is high.  Factor is clamped to [0.75, 1.35].
    """
    factor = 1.12 - (0.18 * confidence + 0.12 * agreement) + 0.22 * conflict
    factor = max(0.75, min(1.35, factor))
    return radius * factor, factor


# ── Main entry point ─────────────────────────────────────────────────────────

def run_impact_zone(report, multi: dict, spatial: dict) -> dict:
    """
    Infer the geographic impact zone polygon for a field report.

    Args:
        report:  FieldReportCreate instance.
        multi:   Multimodal understanding output dict.
        spatial: Spatial evidence output dict.

    Returns:
        Dict with keys: geometry (GeoJSON or None), confidence, spatial_extent_m,
        spatial_uncertainty_m, radius_information, contributing_reports.
    """
    # ── Collect all trusted coordinate sources ────────────────────────────────
    coords: list[tuple[float, float]] = []

    if report.latitude is not None:
        coords.append((report.latitude, report.longitude))

    # NLP-extracted place / highway coordinates (from gazetteer hits)
    coords += [
        tuple(x["coordinates"])
        for x in multi["locations"]
        if x.get("coordinates")
    ]

    # Supporting peer reports' locations
    coords += [
        (x["latitude"], x["longitude"])
        for x in spatial["supporting_reports"]
    ]

    # EXIF coordinates from the image (may differ from submitted GPS)
    exif_coords = multi["geo_evidence"].get("coordinates")
    if exif_coords:
        coords.append(tuple(exif_coords))

    # ── Compute adaptive radius ───────────────────────────────────────────────
    confidence = multi["incident"]["final_confidence"]
    agreement  = spatial["agreement_score"]
    conflict   = spatial["conflict_score"]
    incident   = multi["incident"]["final_incident"]

    base = _base_radius(incident)

    # Cluster spread: how spread out are the peer reports that include this report?
    spreads = [
        c.get("spatial_spread_m", 0)
        for c in spatial["clusters"]
        if report.report_id in c.get("contributing_reports", [])
    ]
    spread = max(spreads, default=0)

    raw, detail = _adaptive_radius(
        base,
        report.gps_accuracy_meters,
        confidence,
        agreement,
        spread,
        len(spatial["supporting_reports"]),
    )

    # Cold-start: no supporting reports → apply minimum radius floor
    cold_start = not spatial["supporting_reports"]
    minimum = DEFAULT_FLOOD_COLD_START_RADIUS_M if incident == "FLOOD" else DEFAULT_COLD_START_RADIUS_M
    if cold_start:
        raw = max(raw, minimum)

    final, factor = _adjust_for_confidence(raw, confidence, agreement, conflict)

    if not coords:
        return {
            "geometry":   None,
            "confidence": 0.0,
            "radius_information": {
                **detail,
                "final_radius_m": final,
                "reason": "no coordinates available",
            },
            "contributing_reports": [report.report_id],
        }

    # ── Build union polygon ───────────────────────────────────────────────────
    geometry = _merge_zones([_buffer_m(_point(*p), final) for p in coords])

    # Zone confidence: how well-located is the zone (not related to incident confidence)
    zone_confidence = max(0.0, min(1.0,
        (confidence * 0.65 + agreement * 0.25 + spatial["freshness_score"] * 0.10)
        * (1 - conflict * 0.40)
    ))

    # Trusted reporters get higher geo reliability (their GPS is more trusted)
    reporter_role = str(
        report.metadata.get("reporter_role", report.metadata.get("source_type", ""))
    ).upper()
    trusted = reporter_role in {"TRUSTED_OFFICER", "OFFICIAL"}
    geo_reliability = TRUSTED_OFFICER_GEO_RELIABILITY if trusted else DEFAULT_GEO_RELIABILITY
    zone_confidence = max(0.0, min(1.0, zone_confidence * geo_reliability))

    return {
        "geometry":            mapping(geometry),
        "confidence":          zone_confidence,
        "spatial_extent_m":    final,
        "spatial_uncertainty_m": (report.gps_accuracy_meters or 30) + spread,
        "source_trust": {
            "geo_reliability": geo_reliability,
            "policy": (
                "trusted officer gets higher geo reliability; "
                "GPS/EXIF conflicts are preserved as evidence, never silently overwritten"
            ),
        },
        "radius_information": {
            **detail,
            "cluster_spread_m":               spread,
            "cold_start_minimum_applied":      cold_start,
            "cold_start_minimum_radius_m":     minimum if cold_start else None,
            "confidence_expansion_factor":     factor,
            "final_radius_m":                  final,
            "explanation": (
                "base radius adjusted for GPS uncertainty, DBSCAN cluster spread, "
                "peer corroboration, and confidence; zone size ≠ zone confidence"
            ),
        },
        "contributing_reports": (
            [report.report_id] + [x["report_id"] for x in spatial["supporting_reports"]]
        ),
    }
