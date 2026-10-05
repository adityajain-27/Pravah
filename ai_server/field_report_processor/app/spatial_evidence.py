from __future__ import annotations
"""
Spatial evidence intelligence.

Queries the DB for nearby field reports AND active disruptions (including
Sachet government alerts) that spatially and temporally overlap with the
incoming report.  Returns agreement/conflict scores that feed into C.
"""

import math
from datetime import timezone, timedelta

import numpy as np
from sklearn.cluster import DBSCAN
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from field_report_processor.app.config import (
    TEMPORAL_WINDOW_HOURS,
    HISTORICAL_RADIUS_M,
    DBSCAN_EPS_METERS,
    DBSCAN_MIN_SAMPLES,
)
from field_report_processor.app.db import nearby_reports, DB_TO_INCIDENT, _as_naive_utc

# ── Incident compatibility groups ────────────────────────────────────────────
# These pairs are treated as "compatible" even when not identical labels,
# because they commonly co-occur (e.g. a landslide causes a road blockage).
_COMPATIBLE_GROUPS = [
    {"LANDSLIDE", "ROAD_BLOCKAGE", "ROAD_DAMAGE"},
    {"FLOOD", "ROAD_BLOCKAGE", "TRAFFIC_DISRUPTION"},
]
_SEVERITY_ORDER = {"UNKNOWN": 0, "LOW": 1, "MODERATE": 2, "HIGH": 3, "CRITICAL": 4}

# DB disruption type → pipeline incident label (for Sachet / govt alerts)
_DISRUPTION_TYPE_MAP = {
    "landslide":          "LANDSLIDE",
    "flood":              "FLOOD",
    "road_damage":        "ROAD_DAMAGE",
    "road_blockage":      "ROAD_BLOCKAGE",
    "bridge_damage":      "BRIDGE_DAMAGE",
    "traffic_disruption": "TRAFFIC_DISRUPTION",
    "congestion":         "TRAFFIC_DISRUPTION",
    "other":              "OTHER",
}


# ── Haversine distance ───────────────────────────────────────────────────────

def _distance_m(a: tuple | None, b: tuple | None) -> float | None:
    """Return great-circle distance in metres between two (lat, lon) pairs."""
    if not a or not b:
        return None
    la1, lo1, la2, lo2 = map(math.radians, [a[0], a[1], b[0], b[1]])
    return (
        6_371_000
        * 2
        * math.asin(
            math.sqrt(
                math.sin((la2 - la1) / 2) ** 2
                + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
            )
        )
    )


# ── Temporal freshness ───────────────────────────────────────────────────────

def _freshness(current, historic, half_life_hours: float = 12) -> float:
    """Exponential decay freshness score (1.0 = same timestamp, → 0 with age)."""
    if not current or not historic:
        return 0.35
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    if historic.tzinfo is None:
        historic = historic.replace(tzinfo=timezone.utc)
    hours = abs((current - historic).total_seconds()) / 3600
    return math.exp(-math.log(2) * hours / half_life_hours)


# ── Agreement scoring ────────────────────────────────────────────────────────

def _agreement(current: dict, other: dict, distance_m: float | None, fresh: float) -> tuple[float, bool]:
    """
    Score how much `other` supports `current`.

    Returns (score 0–1, compatible bool).
    Compatible = same label OR labels belong to a known co-occurrence group.
    """
    a = current["final_incident"]
    b = other["incident"]
    compatible = a == b or any(a in grp and b in grp for grp in _COMPATIBLE_GROUPS)

    sev_a = _SEVERITY_ORDER.get(current.get("severity", "UNKNOWN"), 0)
    sev_b = _SEVERITY_ORDER.get(other.get("severity", "UNKNOWN"), 0)
    severity_compatible = abs(sev_a - sev_b) <= 1

    dist_factor = max(0, 1 - (distance_m or 0) / 25_000)
    score = (
        (0.40 if compatible else 0.05)
        + (0.08 if severity_compatible else 0)
        + 0.22 * fresh
        + 0.20 * dist_factor
        + 0.10 * other.get("confidence", 0)
    )
    return min(1.0, score), compatible


# ── Conflict scoring ─────────────────────────────────────────────────────────

def _conflict(current: dict, other: dict, distance_m: float | None, fresh: float) -> tuple[float, list[str]]:
    """
    Score how much `other` contradicts `current`.

    Returns (score 0–1, list of conflict reasons).
    """
    a = current["final_incident"]
    b = other["incident"]
    incompatible = not (
        a == b
        or {a, b} in [{"LANDSLIDE", "ROAD_BLOCKAGE"}, {"FLOOD", "ROAD_BLOCKAGE"}]
    )

    sev_a = _SEVERITY_ORDER.get(current.get("severity", "UNKNOWN"), 0)
    sev_b = _SEVERITY_ORDER.get(other.get("severity", "UNKNOWN"), 0)
    severe_mismatch = abs(sev_a - sev_b) >= 2

    dist_factor = max(0, 1 - (distance_m or 0) / 5_000)
    score = (
        (0.55 if incompatible else 0)
        + (0.25 if severe_mismatch else 0)
        + 0.20 * fresh * dist_factor
    )
    reasons = [
        r for r in [
            "incident conflict" if incompatible else None,
            "severity conflict" if severe_mismatch else None,
        ]
        if r
    ]
    return min(1.0, score), reasons


# ── DBSCAN clustering ────────────────────────────────────────────────────────

def _cluster(reports: list[dict], eps_m: float = DBSCAN_EPS_METERS) -> list[dict]:
    """
    Group spatially close reports into clusters using DBSCAN.

    Noise points become singleton clusters so downstream code always has
    usable cluster statistics even with a single report (cold start).
    """
    valid = [r for r in reports if r.get("latitude") is not None and r.get("longitude") is not None]
    if not valid:
        return []

    coords = np.radians(np.array([[r["latitude"], r["longitude"]] for r in valid]))
    labels = DBSCAN(
        eps=eps_m / 6_371_000, min_samples=DBSCAN_MIN_SAMPLES, metric="haversine"
    ).fit_predict(coords)

    groups: dict[str, list[dict]] = {}
    for idx, label in enumerate(labels):
        key = f"NOISE-{idx}" if label == -1 else f"CLUSTER-{label + 1:03d}"
        groups.setdefault(key, []).append(valid[idx])

    output = []
    for cluster_id, members in groups.items():
        lats = [m["latitude"] for m in members]
        lons = [m["longitude"] for m in members]
        centroid = (sum(lats) / len(lats), sum(lons) / len(lons))
        spread = max(
            (_distance_m((m["latitude"], m["longitude"]), centroid) or 0) for m in members
        )
        composition: dict[str, int] = {}
        for m in members:
            composition[m["incident"]] = composition.get(m["incident"], 0) + 1
        dominant = max(composition, key=composition.get)  # type: ignore[arg-type]
        output.append({
            "cluster_id":                cluster_id,
            "report_ids":                [m["report_id"] for m in members],
            "contributing_reports":      [m["report_id"] for m in members],
            "centroid":                  {"latitude": centroid[0], "longitude": centroid[1]},
            "spatial_spread_m":          spread,
            "spatial_spread_meters":     spread,
            "number_of_reports":         len(members),
            "dominant_incident":         dominant,
            "incident_composition":      composition,
            "average_freshness":         sum(m.get("freshness", 1) for m in members) / len(members),
            "average_confidence":        sum(m.get("confidence", 0) for m in members) / len(members),
        })
    return output


# ── Sachet / govt alert ingestion ────────────────────────────────────────────

_SACHET_SEVERITY_MAP = {
    "extreme": "CRITICAL",
    "severe": "HIGH",
    "moderate": "MODERATE",
    "minor": "LOW",
    "unknown": "MODERATE",
}

_SACHET_CERTAINTY_WEIGHT = {
    "observed": 0.90,
    "likely": 0.80,
    "possible": 0.65,
    "unlikely": 0.35,
    "unknown": 0.60,
}


def _infer_sachet_incident_type(event_text: str, description_text: str) -> str:
    combined = f"{event_text or ''} {description_text or ''}".lower()
    if any(k in combined for k in ("landslide", "mudslide", "rockfall", "land slide", "sinkhole", "earthquake")):
        return "LANDSLIDE"
    if any(k in combined for k in ("bridge", "culvert")):
        return "BRIDGE_DAMAGE"
    if any(k in combined for k in ("road block", "blocked", "closure")):
        return "ROAD_BLOCKAGE"
    if any(k in combined for k in ("flood", "inundation", "water level", "danger level", "heavy rain", "rainfall", "thunderstorm", "cloudburst")):
        return "FLOOD"
    return "FLOOD"


async def _nearby_disruptions(
    db: AsyncSession, lat: float, lon: float, radius_m: float, since
) -> list[dict]:
    """
    Query active disruptions AND `sachet_alerts` CAP alerts near this location.
    """
    sql = text("""
        SELECT
            disruption_id::text       AS report_id,
            type                      AS type,
            severity                  AS severity,
            confidence                AS confidence,
            source_ref                AS source_ref,
            started_at                AS captured_at,
            ST_Y(ST_Centroid(geom::geometry))  AS latitude,
            ST_X(ST_Centroid(geom::geometry))  AS longitude
        FROM disruptions
        WHERE status = 'active'
          AND geom IS NOT NULL
          AND ST_DWithin(
                geom::geography,
                ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                :radius_m
              )
          AND started_at >= :since
    """)
    result = await db.execute(sql, {
        "lat": lat, "lon": lon, "radius_m": radius_m, "since": since
    })
    rows = result.mappings().all()
    out = []
    for r in rows:
        out.append({
            "report_id":   r["report_id"],
            "latitude":    r["latitude"],
            "longitude":   r["longitude"],
            "captured_at": r["captured_at"],
            "type":        r["type"],
            "severity":    r["severity"],
            "confidence":  float(r["confidence"] or 0.75),  # govt source default
            "source_ref":  r["source_ref"],
            "incident_type": None,  # use type mapping below
        })

    # Also query `sachet_alerts` directly (government CAP alerts with preserved description & polygon)
    try:
        sachet_sql = text("""
            SELECT
                identifier                        AS identifier,
                COALESCE(event_name, event)       AS event_name,
                description                       AS description,
                severity                          AS severity,
                certainty                         AS certainty,
                effective                         AS captured_at,
                ST_Y(ST_Centroid(geom::geometry)) AS latitude,
                ST_X(ST_Centroid(geom::geometry)) AS longitude
            FROM sachet_alerts
            WHERE geom IS NOT NULL
              AND ST_DWithin(
                    geom::geography,
                    ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
                    :radius_m
                  )
              AND effective >= :since
        """)
        sachet_res = await db.execute(sachet_sql, {
            "lat": lat, "lon": lon, "radius_m": radius_m, "since": since
        })
        for sr in sachet_res.mappings().all():
            inc_label = _infer_sachet_incident_type(sr["event_name"], sr["description"])
            sev_label = _SACHET_SEVERITY_MAP.get(str(sr["severity"] or "").lower(), "MODERATE")
            conf = _SACHET_CERTAINTY_WEIGHT.get(str(sr["certainty"] or "").lower(), 0.75)
            out.append({
                "report_id":     f"sachet:{sr['identifier']}",
                "latitude":      sr["latitude"],
                "longitude":     sr["longitude"],
                "captured_at":   sr["captured_at"],
                "type":          inc_label.lower(),
                "severity":      sev_label,
                "confidence":    conf,
                "source_ref":    f"sachet:{sr['identifier']}",
                "incident_type": inc_label,
            })
    except Exception:
        pass

    return out


# ── Main entry point ─────────────────────────────────────────────────────────

async def run_spatial_evidence(db: AsyncSession, report, multi: dict) -> dict:
    """
    Gather and score all nearby evidence for the incoming report.

    Sources queried:
      - `field_reports` table: peer reports within 25km / 72hr window
      - `disruptions` table:   active disruptions (including Sachet alerts)
                               within the same radius

    Returns a dict with agreement_score, conflict_score, freshness_score,
    supporting_reports, conflicting_reports, clusters, and reasoning.
    """
    if report.latitude is None:
        return {
            "nearby_reports":      [],
            "clusters":            [],
            "supporting_reports":  [],
            "compatible_reports":  [],
            "conflicting_reports": [],
            "agreement_score":     0.0,
            "conflict_score":      0.0,
            "freshness_score":     1.0,
            "reasoning":           [],
            "temporal_explanation": "no location — spatial evidence skipped",
        }

    since = _as_naive_utc(report.timestamp) - timedelta(hours=TEMPORAL_WINDOW_HOURS)

    # ── Fetch peer field reports ──────────────────────────────────────────────
    peer_rows = await nearby_reports(
        db=db,
        lat=report.latitude,
        lon=report.longitude,
        since=since,
        radius_m=HISTORICAL_RADIUS_M,
        exclude_report_id=report.report_id,
    )

    # ── Fetch active disruptions / Sachet alerts ──────────────────────────────
    disruption_rows = await _nearby_disruptions(
        db, report.latitude, report.longitude, HISTORICAL_RADIUS_M, since
    )

    # ── Build unified evidence list ───────────────────────────────────────────
    current = {**multi["incident"], "severity": multi["severity"]["severity"]}
    rows: list[dict] = []

    def _process_row(r: dict, is_disruption: bool = False) -> None:
        incident_label = (
            r.get("incident_type")
            or _DISRUPTION_TYPE_MAP.get(str(r.get("type", "")), "OTHER")
            if is_disruption
            else (r.get("incident_type") or DB_TO_INCIDENT.get(r.get("type", ""), "OTHER"))
        )
        d = _distance_m((report.latitude, report.longitude), (r["latitude"], r["longitude"]))
        f = _freshness(report.timestamp, r["captured_at"])
        severity_raw = r.get("severity", "UNKNOWN")
        other = {
            "report_id":          r["report_id"],
            "latitude":           r["latitude"],
            "longitude":          r["longitude"],
            "timestamp":          r["captured_at"].isoformat() if r.get("captured_at") else None,
            "incident":           incident_label,
            "confidence":         float(r.get("confidence") or 0),
            "severity":           severity_raw.upper() if severity_raw else "UNKNOWN",
            "source":             "disruption" if is_disruption else "field_report",
            "source_ref":         r.get("source_ref"),
        }
        ag, compat = _agreement(current, other, d, f)
        co, reasons = _conflict(current, other, d, f)
        other.update(
            distance_m=d,
            freshness=f,
            agreement=ag,
            conflict=co,
            compatible=compat,
            conflict_reasons=reasons,
        )
        rows.append(other)

    for r in peer_rows:
        _process_row(r, is_disruption=False)
    for r in disruption_rows:
        _process_row(r, is_disruption=True)

    # ── Cluster all evidence including the current report ─────────────────────
    cluster_input = [{
        "report_id": report.report_id,
        "latitude":  report.latitude,
        "longitude": report.longitude,
        "incident":  multi["incident"]["final_incident"],
    }] + rows

    clusters = _cluster(cluster_input)
    supporting  = [r for r in rows if r["agreement"] >= 0.55 and r["conflict"] < 0.5]
    conflicting = [r for r in rows if r["conflict"] >= 0.5]

    return {
        "nearby_reports":      rows,
        "clusters":            clusters,
        "supporting_reports":  supporting,
        "compatible_reports":  [r for r in rows if r["compatible"]],
        "conflicting_reports": conflicting,
        "agreement_score":     sum(r["agreement"] for r in rows) / len(rows) if rows else 0.0,
        "conflict_score":      sum(r["conflict"] for r in rows) / len(rows) if rows else 0.0,
        "freshness_score":     sum(r["freshness"] for r in rows) / len(rows) if rows else 1.0,
        "reasoning": [
            f"{r['report_id']} ({r.get('source', 'field_report')}) is "
            f"{'compatible' if r['compatible'] else 'incompatible'} "
            f"[agreement={r['agreement']:.2f}, conflict={r['conflict']:.2f}]"
            for r in rows
        ],
        "temporal_explanation": (
            "exponential 12-hour half-life freshness decay; "
            "Sachet/govt alerts included as spatial evidence"
        ),
    }
