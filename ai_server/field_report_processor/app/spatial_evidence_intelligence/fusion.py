"""
Spatial evidence intelligence fusion — now async, reads nearby reports
from the DB instead of the in-memory MemoryStore.

Key changes vs old version:
  - `run()` is async and takes a db session instead of a `repo` argument.
  - Nearby report dicts come from DB rows (ST_X/ST_Y + type/severity cols).
  - `intelligence_json` blob is gone; incident/severity are read from DB
    columns directly (mapped to pipeline labels via DB_TO_INCIDENT).
  - `ai_confidence` defaulted to 0 (not stored — its 10% weight in
    agreement() makes this a safe approximation).
"""

from sqlalchemy.ext.asyncio import AsyncSession

from .historical_report_retrieval import retrieve
from .time_aware_evidence_matching import freshness
from .spatial_clustering import cluster
from .cross_report_agreement import agreement
from .conflict_detection import conflict
from field_report_processor.app.multimodal_understanding.exif_geotag_intelligence import distance_m
from field_report_processor.app.db import DB_TO_INCIDENT


async def run(db: AsyncSession, report, multi: dict) -> dict:
    nearby = await retrieve(db, report)
    rows = []

    for r in nearby:
        # Map DB enum values → pipeline internal labels
        incident_label = (
            r.get("incident_type")                    # AI-inferred label if set
            or DB_TO_INCIDENT.get(r.get("type", ""), "OTHER")
        )

        d = distance_m(
            (report.latitude, report.longitude),
            (r["latitude"], r["longitude"]),
        )
        f = freshness(report.timestamp, r["captured_at"])

        other = {
            "report_id":         r["report_id"],
            "latitude":          r["latitude"],
            "longitude":         r["longitude"],
            "timestamp":         r["captured_at"].isoformat() if r["captured_at"] else None,
            "incident":          incident_label,
            "confidence":        0,          # not stored — see module docstring
            "severity":          r.get("severity", "UNKNOWN").upper()
                                 if r.get("severity") else "UNKNOWN",
            "source_information": "stored field report",
        }

        current = {**multi["incident"], "severity": multi["severity"]["severity"]}
        ag, compat = agreement(current, other, d, f)
        co, reasons = conflict(current, other, d, f)

        other.update(
            distance_m=d,
            freshness=f,
            agreement=ag,
            conflict=co,
            compatible=compat,
            conflict_reasons=[x for x in reasons if x],
        )
        rows.append(other)

    clusters = cluster(
        (
            [{
                "report_id": report.report_id,
                "latitude":  report.latitude,
                "longitude": report.longitude,
                "incident":  multi["incident"]["final_incident"],
            }]
            if report.latitude is not None
            else []
        ) + rows
    )

    supporting  = [r for r in rows if r["agreement"] >= .55 and r["conflict"] < .5]
    conflicts_  = [r for r in rows if r["conflict"] >= .5]

    return {
        "nearby_reports":      rows,
        "clusters":            clusters,
        "supporting_reports":  supporting,
        "compatible_reports":  [r for r in rows if r["compatible"]],
        "conflicting_reports": conflicts_,
        "agreement_score":     sum(r["agreement"] for r in rows) / len(rows) if rows else 0,
        "conflict_score":      sum(r["conflict"]  for r in rows) / len(rows) if rows else 0,
        "freshness_score":     sum(r["freshness"] for r in rows) / len(rows) if rows else 1.0,
        "reasoning": [
            f"{r['report_id']} is spatially and temporally "
            f"{'compatible' if r['compatible'] else 'incompatible'}"
            for r in rows
        ],
        "temporal_explanation": (
            "exponential 12-hour half-life; old evidence remains stored "
            "with reduced contribution"
        ),
    }
